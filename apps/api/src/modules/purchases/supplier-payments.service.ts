import { formatLempiras, type PurchaseView } from "@goat2caps/shared";
import { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { conflict, notFound } from "../../errors/app-error.js";
import { FinancialMovementModel, PurchaseModel } from "../../models/index.js";
import { clientIdempotencyKey } from "../inventory/inventory.service.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { recordMovement, reverseMovement } from "../../services/ledger.js";
import { assertFilesOfKind } from "../files/files.service.js";
import { getPurchase } from "./purchases.service.js";

/**
 * Registrar un pago al proveedor cuando ocurre (P-09 sigue abierto: no se impone un momento). Puede
 * ser en partes; la suma no supera el costo de la adquisición. Entra al libro como egreso.
 */
export async function registerSupplierPayment(purchaseId: string, input: {
  amount: bigint; paidAt: string; method: string; reference?: string | undefined; proofFileIds?: string[] | undefined;
}, clientKey: string, actor: Actor): Promise<PurchaseView> {
  const idempotencyKey = `supplier-payment:${clientIdempotencyKey(actor, clientKey)}`;
  if (await FinancialMovementModel.exists({ idempotencyKey, purchaseId })) return getPurchase(purchaseId);
  if (input.proofFileIds?.length) await assertFilesOfKind(input.proofFileIds, "PURCHASE_PROOF");
  await inTransaction(async (session) => {
    const purchase = await PurchaseModel.findById(purchaseId).session(session);
    if (!purchase) throw notFound("La adquisición no existe");
    if (purchase.status === "CANCELLED") throw conflict("PURCHASE_CLOSED", "La adquisición está cancelada");
    const paid = purchase.supplierPayments.filter((payment) => payment.status === "ACTIVE").reduce((sum, payment) => sum + payment.amountCents, 0n);
    const remaining = purchase.totalCostCents - paid;
    if (input.amount > remaining) {
      throw conflict("AMOUNT_EXCEEDS_PAYABLE", `El pago supera lo pendiente con el proveedor (${formatLempiras(remaining)})`, { remainingCents: remaining.toString() });
    }
    const paymentId = new Types.ObjectId();
    const paidAt = new Date(`${input.paidAt}T12:00:00-06:00`);
    const movement = await recordMovement({
      type: "SUPPLIER_PAYMENT_OUT", direction: "OUT", amountCents: input.amount, occurredAt: paidAt, purchaseId: purchase._id,
      description: `Pago a ${purchase.supplierSnapshot.name} por ${purchase.code}`, idempotencyKey
    }, actor, session);
    purchase.supplierPayments.push({
      _id: paymentId, amountCents: input.amount, paidAt, method: input.method, reference: input.reference || null,
      proofFileIds: (input.proofFileIds ?? []).map((fileId) => new Types.ObjectId(fileId)), status: "ACTIVE", voidReason: null,
      financialMovementId: movement._id, recordedBy: actor.userId, createdAt: new Date()
    });
    await purchase.save({ session });
    await writeAudit(actor, { action: "purchase.supplier_paid", entity: "purchase", entityId: purchase._id, after: { code: purchase.code, amountCents: input.amount.toString() } }, session);
  });
  return getPurchase(purchaseId);
}

export async function voidSupplierPayment(purchaseId: string, paymentId: string, reason: string, actor: Actor): Promise<PurchaseView> {
  await inTransaction(async (session) => {
    const purchase = await PurchaseModel.findById(purchaseId).session(session);
    if (!purchase) throw notFound("La adquisición no existe");
    const payment = purchase.supplierPayments.find((item) => item._id.equals(paymentId));
    if (!payment) throw notFound("El pago no existe");
    if (payment.status === "VOIDED") throw conflict("ALREADY_VOIDED", "El pago ya está anulado");
    await reverseMovement(payment.financialMovementId, reason, actor, session);
    payment.status = "VOIDED";
    payment.voidReason = reason;
    await purchase.save({ session });
    await writeAudit(actor, { action: "purchase.supplier_payment_voided", entity: "purchase", entityId: purchase._id, reason, after: { amountCents: payment.amountCents.toString() } }, session);
  });
  return getPurchase(purchaseId);
}
