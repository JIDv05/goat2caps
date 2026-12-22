import { formatLempiras, type CancellationResolution, type OrderView } from "@goat2caps/shared";
import { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { AppError, conflict, notFound } from "../../errors/app-error.js";
import { DeliveryModel, FinancialMovementModel, OrderModel, PaymentModel } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { assertFilesOfKind } from "../files/files.service.js";
import { applyMovement } from "../inventory/inventory.service.js";
import { getOrder } from "./orders.service.js";

/**
 * Cancelar un pedido (RN-08). Libera las unidades apartadas (stock y encargos ya recibidos) y deja
 * la resolución del dinero «en negociación». No devuelve ni retiene nada automáticamente.
 * Lo encargado que aún no llega sigue su curso: al recibirlo entrará como stock disponible.
 */
export async function cancelOrder(id: string, reason: string, actor: Actor): Promise<OrderView> {
  await inTransaction(async (session) => {
    const order = await OrderModel.findById(id).session(session);
    if (!order) throw notFound("El pedido no existe");
    if (order.status === "CANCELLED") throw conflict("ORDER_ALREADY_CANCELLED", "El pedido ya está cancelado");
    if (order.status === "DELIVERED") throw conflict("ORDER_DELIVERED", "Un pedido entregado no se cancela");
    if (await DeliveryModel.exists({ orderId: order._id, status: { $in: ["SCHEDULED", "IN_TRANSIT", "FAILED"] } }).session(session)) {
      throw conflict("DELIVERY_ACTIVE", "Cancela primero la entrega programada de este pedido");
    }
    for (const item of order.items) {
      const reserved = item.fulfillment === "STOCK" ? item.stockReserved : item.procurementStatus === "RECEIVED";
      if (!reserved) continue;
      await applyMovement({
        productId: item.productId, type: "RELEASE", quantity: item.quantity, orderId: order._id, orderItemId: item._id,
        reason: `Pedido ${order.code} cancelado`, idempotencyKey: `order:${order._id.toString()}:${item._id.toString()}:release`
      }, actor, session);
      if (item.fulfillment === "STOCK") item.stockReserved = false;
    }
    const now = new Date();
    order.cancellation = {
      reason,
      cancelledAt: now,
      cancelledBy: actor.userId,
      statusAtCancellation: order.status,
      resolution: "PENDING_NEGOTIATION",
      advancePaidCents: order.paidVerifiedCents,
      refundedCents: 0n,
      retainedCents: 0n,
      notes: "",
      refund: null,
      resolvedAt: null,
      resolvedBy: null
    };
    order.statusHistory.push({ from: order.status, to: "CANCELLED", at: now, by: actor.userId });
    order.status = "CANCELLED";
    await order.save({ session });
    await writeAudit(actor, {
      action: "order.cancelled", entity: "order", entityId: order._id, reason,
      after: { code: order.code, statusAtCancellation: order.cancellation.statusAtCancellation, paidVerifiedCents: order.paidVerifiedCents.toString() }
    }, session);
  });
  return getOrder(id);
}

/**
 * Registrar lo negociado por WhatsApp (solo `payments:refund`). devuelto + retenido = pagado y
 * verificado. Si hay devolución, se anota cómo se hizo y entra al libro como salida; el ingreso
 * original no se toca. Se resuelve una sola vez.
 */
export async function resolveCancellation(
  id: string,
  input: {
    refundAmount: bigint | null;
    notes: string;
    refund?: { method: string; paidAt: string; bankName?: string | undefined; bankReference?: string | undefined; proofFileIds?: string[] | undefined } | undefined;
  },
  actor: Actor
): Promise<OrderView> {
  if (input.refund?.proofFileIds?.length) await assertFilesOfKind(input.refund.proofFileIds, "PAYMENT_PROOF");
  await inTransaction(async (session) => {
    const order = await OrderModel.findById(id).session(session);
    if (!order) throw notFound("El pedido no existe");
    if (order.status !== "CANCELLED" || !order.cancellation) throw conflict("ORDER_NOT_CANCELLED", "Solo se resuelve la cancelación de un pedido cancelado");
    if (order.cancellation.resolvedAt) throw conflict("ALREADY_RESOLVED", "Esta cancelación ya se resolvió");
    if (await PaymentModel.exists({ orderId: order._id, status: "SUBMITTED" }).session(session)) {
      throw conflict("PAYMENTS_PENDING", "Verifica o rechaza primero los abonos pendientes de este pedido");
    }
    const paid = order.paidVerifiedCents;
    const refunded = input.refundAmount ?? 0n;
    if (refunded < 0n || refunded > paid) {
      throw new AppError(400, "INVALID_REFUND", `La devolución debe estar entre L 0.00 y ${formatLempiras(paid)} (lo pagado y verificado)`);
    }
    if (refunded > 0n && !input.refund) throw new AppError(400, "REFUND_DETAILS_REQUIRED", "Indica cómo y cuándo se devolvió el dinero");
    const resolution: CancellationResolution = paid === 0n ? "NO_PAYMENT"
      : refunded === paid ? "FULL_REFUND" : refunded === 0n ? "FULL_RETENTION" : "PARTIAL_REFUND";

    let refund: NonNullable<typeof order.cancellation.refund> | null = null;
    if (refunded > 0n && input.refund) {
      const paidAt = new Date(`${input.refund.paidAt}T12:00:00-06:00`);
      const [movement] = await FinancialMovementModel.create([{
        type: "CUSTOMER_REFUND_OUT",
        direction: "OUT",
        amountCents: refunded,
        occurredAt: paidAt,
        orderId: order._id,
        description: `Devolución por cancelación del pedido ${order.code} (${order.customerSnapshot.name})`,
        recordedBy: actor.userId,
        idempotencyKey: `order:${order._id.toString()}:refund`
      }], { session });
      refund = {
        method: input.refund.method, paidAt, bankName: input.refund.bankName || null, bankReference: input.refund.bankReference || null,
        proofFileIds: (input.refund.proofFileIds ?? []).map((fileId) => new Types.ObjectId(fileId)), financialMovementId: movement!._id
      };
    }
    order.cancellation.advancePaidCents = paid;
    order.cancellation.refundedCents = refunded;
    order.cancellation.retainedCents = paid - refunded;
    order.cancellation.resolution = resolution;
    order.cancellation.notes = input.notes;
    order.cancellation.refund = refund;
    order.cancellation.resolvedAt = new Date();
    order.cancellation.resolvedBy = actor.userId;
    order.markModified("cancellation");
    await order.save({ session });
    await writeAudit(actor, {
      action: "order.cancellation_resolved", entity: "order", entityId: order._id, reason: input.notes,
      after: { resolution, paidCents: paid.toString(), refundedCents: refunded.toString(), retainedCents: (paid - refunded).toString() }
    }, session);
  });
  return getOrder(id);
}
