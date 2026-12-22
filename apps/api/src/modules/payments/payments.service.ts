import { formatLempiras, normalizeText, type Page, type PaymentMethod, type PaymentStatus, type PaymentView } from "@goat2caps/shared";
import { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { conflict, notFound } from "../../errors/app-error.js";
import { FinancialMovementModel, OrderModel, PaymentModel } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { assertFilesOfKind } from "../files/files.service.js";
import { clientIdempotencyKey } from "../inventory/inventory.service.js";
import { refreshOrderStatus } from "../orders/order-status.js";
import { toPaymentViews } from "./payment-views.js";

const CLOSED_FOR_PAYMENTS = new Set(["CANCELLED", "DELIVERED"]);

export interface RegisterPaymentInput {
  amount: bigint;
  method: PaymentMethod;
  paidAt: string;
  bankName?: string | undefined;
  bankReference?: string | undefined;
  proofFileIds?: string[] | undefined;
  notes?: string | undefined;
}

/** "BAC" + "123-456" → "bac|123456": la misma transferencia escrita distinto se detecta igual. */
function referenceKeyOf(bankName: string | undefined, reference: string | undefined): string | null {
  if (!reference) return null;
  return `${normalizeText(bankName ?? "").replace(/[^a-z0-9]/g, "")}|${normalizeText(reference).replace(/[^a-z0-9]/g, "")}`;
}

/**
 * Registra un abono con su comprobante. Queda POR VERIFICAR: no suma a lo pagado (RN-05).
 * Se aceptan varios abonos (D-05), pero ninguno puede hacer que lo abonado supere el total (T-24).
 */
export async function registerPayment(orderId: string, input: RegisterPaymentInput, clientKey: string, actor: Actor): Promise<PaymentView> {
  const idempotencyKey = clientIdempotencyKey(actor, clientKey);
  const existing = await PaymentModel.findOne({ idempotencyKey }).lean();
  if (existing) return (await paymentViewsFor([existing]))[0]!;
  if (input.proofFileIds?.length) await assertFilesOfKind(input.proofFileIds, "PAYMENT_PROOF");

  const paymentId = await inTransaction(async (session) => {
    const order = await OrderModel.findById(orderId).session(session);
    if (!order) throw notFound("El pedido no existe");
    if (CLOSED_FOR_PAYMENTS.has(order.status)) throw conflict("ORDER_CLOSED", "El pedido ya no admite abonos");
    const remaining = order.totalCents - order.paidVerifiedCents - order.pendingVerificationCents;
    if (input.amount > remaining) {
      throw conflict("AMOUNT_EXCEEDS_BALANCE", remaining > 0n
        ? `El abono supera lo pendiente. Falta ${formatLempiras(remaining)} (contando abonos por verificar)`
        : "El pedido ya no tiene saldo por cubrir (revisa los abonos por verificar)", { remainingCents: remaining.toString() });
    }
    const referenceKey = referenceKeyOf(input.bankName, input.bankReference);
    if (referenceKey) {
      const repeated = await PaymentModel.findOne({ referenceKey, status: { $ne: "REJECTED" } }).session(session).select("code").lean();
      if (repeated) throw conflict("DUPLICATE_REFERENCE", `Esa referencia bancaria ya se registró en el abono ${repeated.code}`);
    }

    const [payment] = await PaymentModel.create([{
      code: await nextCode("PAG", { yearly: true, session }),
      orderId: order._id,
      // Mientras el adelanto no esté verificado, todo abono cuenta para el adelanto.
      type: order.depositVerifiedAt ? "BALANCE" : "DEPOSIT",
      method: input.method,
      amountCents: input.amount,
      paidAt: new Date(`${input.paidAt}T12:00:00-06:00`),
      bankName: input.bankName || null,
      bankReference: input.bankReference || null,
      referenceKey,
      proofFileIds: (input.proofFileIds ?? []).map((id) => new Types.ObjectId(id)),
      notes: input.notes ?? "",
      status: "SUBMITTED",
      registeredBy: actor.userId,
      idempotencyKey
    }], { session });
    if (!payment) throw new Error("Payment was not created");
    order.pendingVerificationCents += input.amount;
    await order.save({ session });
    await writeAudit(actor, {
      action: "payment.registered", entity: "payment", entityId: payment._id,
      after: { code: payment.code, order: order.code, type: payment.type, method: payment.method, amountCents: input.amount.toString(), bankReference: payment.bankReference }
    }, session);
    return payment._id;
  });
  return getPayment(paymentId.toString());
}

/**
 * Verificación (solo con `payments:verify`): el abono pasa a contar como pagado, entra al libro
 * financiero y el pedido avanza (adelanto completo → confirmado; total cubierto → listo para
 * entregar). Un abono se verifica una sola vez.
 */
export async function verifyPayment(id: string, actor: Actor): Promise<PaymentView> {
  await inTransaction(async (session) => {
    const now = new Date();
    const payment = await PaymentModel.findOneAndUpdate(
      { _id: id, status: "SUBMITTED" },
      { $set: { status: "VERIFIED", verifiedBy: actor.userId, verifiedAt: now } },
      { new: true, session }
    );
    if (!payment) {
      if (!(await PaymentModel.exists({ _id: id }).session(session))) throw notFound("El abono no existe");
      throw conflict("PAYMENT_NOT_PENDING", "Ese abono ya fue verificado o rechazado");
    }
    const order = await OrderModel.findById(payment.orderId).session(session);
    if (!order) throw notFound("El pedido no existe");
    // Un abono enviado antes de cancelar puede verificarse después: es dinero que sí llegó y entra
    // en la negociación de la cancelación (RN-08).
    if (order.cancellation?.resolvedAt) throw conflict("ORDER_CLOSED", "La cancelación de este pedido ya se resolvió");
    const before = { status: order.status, paidVerifiedCents: order.paidVerifiedCents.toString(), balanceDueCents: order.balanceDueCents.toString() };

    order.paidVerifiedCents += payment.amountCents;
    order.pendingVerificationCents -= payment.amountCents;
    if (order.paidVerifiedCents > order.totalCents) throw conflict("AMOUNT_EXCEEDS_BALANCE", "Lo verificado superaría el total del pedido");
    order.balanceDueCents = order.totalCents - order.paidVerifiedCents;
    if (!order.depositVerifiedAt && order.paidVerifiedCents >= order.depositRequiredCents) order.depositVerifiedAt = now;
    if (!order.fullyPaidAt && order.balanceDueCents === 0n) order.fullyPaidAt = now;
    refreshOrderStatus(order, actor.userId, now);
    await order.save({ session });

    const [movement] = await FinancialMovementModel.create([{
      type: "CUSTOMER_PAYMENT_IN",
      direction: "IN",
      amountCents: payment.amountCents,
      occurredAt: payment.paidAt,
      orderId: order._id,
      paymentId: payment._id,
      description: `Abono ${payment.code} del pedido ${order.code} (${order.customerSnapshot.name})`,
      recordedBy: actor.userId,
      idempotencyKey: `payment:${payment._id.toString()}:in`
    }], { session });
    payment.financialMovementId = movement!._id;
    await payment.save({ session });

    await writeAudit(actor, {
      action: "payment.verified", entity: "payment", entityId: payment._id,
      before: { status: "SUBMITTED", order: before },
      after: { status: "VERIFIED", amountCents: payment.amountCents.toString(), order: { status: order.status, paidVerifiedCents: order.paidVerifiedCents.toString(), balanceDueCents: order.balanceDueCents.toString() } }
    }, session);
  });
  return getPayment(id);
}

/** Rechazo con motivo (comprobante falso, referencia inexistente…). El abono queda en el historial. */
export async function rejectPayment(id: string, reason: string, actor: Actor): Promise<PaymentView> {
  await inTransaction(async (session) => {
    const payment = await PaymentModel.findOneAndUpdate(
      { _id: id, status: "SUBMITTED" },
      { $set: { status: "REJECTED", verifiedBy: actor.userId, verifiedAt: new Date(), rejectionReason: reason } },
      { new: true, session }
    );
    if (!payment) {
      if (!(await PaymentModel.exists({ _id: id }).session(session))) throw notFound("El abono no existe");
      throw conflict("PAYMENT_NOT_PENDING", "Ese abono ya fue verificado o rechazado");
    }
    const order = await OrderModel.findById(payment.orderId).session(session);
    if (order) {
      order.pendingVerificationCents -= payment.amountCents;
      await order.save({ session });
    }
    await writeAudit(actor, {
      action: "payment.rejected", entity: "payment", entityId: payment._id, reason,
      before: { status: "SUBMITTED" }, after: { status: "REJECTED", amountCents: payment.amountCents.toString() }
    }, session);
  });
  return getPayment(id);
}

async function paymentViewsFor(payments: Parameters<typeof toPaymentViews>[0]): Promise<PaymentView[]> {
  const orders = await OrderModel.find({ _id: { $in: payments.map((payment) => payment.orderId) } }).select("code customerSnapshot").lean();
  return toPaymentViews(payments, new Map(orders.map((order) => [order._id.toString(), order])));
}

export async function getPayment(id: string): Promise<PaymentView> {
  const payment = await PaymentModel.findById(id).lean();
  if (!payment) throw notFound("El abono no existe");
  return (await paymentViewsFor([payment]))[0]!;
}

export async function listPayments(query: { page: number; limit: number; status?: PaymentStatus | undefined; orderId?: string | undefined }): Promise<Page<PaymentView>> {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.orderId) filter.orderId = new Types.ObjectId(query.orderId);
  // Los pendientes de verificar, los más antiguos primero (cola de trabajo); el resto, recientes primero.
  const sort = query.status === "SUBMITTED" ? { createdAt: 1 as const } : { createdAt: -1 as const };
  const [payments, total] = await Promise.all([
    PaymentModel.find(filter).sort(sort).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    PaymentModel.countDocuments(filter)
  ]);
  return { items: await paymentViewsFor(payments), page: query.page, limit: query.limit, total };
}
