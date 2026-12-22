import type { PaymentView } from "@goat2caps/shared";
import type { Types } from "mongoose";
import type { OrderRecord, PaymentRecord } from "../../models/index.js";
import { userNames } from "../users/names.js";

type PaymentDoc = PaymentRecord & { _id: Types.ObjectId };
type OrderRef = Pick<OrderRecord, "code" | "customerSnapshot">;

export const proofUrl = (fileId: Types.ObjectId) => `/api/admin/payments/proofs/${fileId.toString()}`;

export async function toPaymentViews(payments: PaymentDoc[], orders: Map<string, OrderRef>): Promise<PaymentView[]> {
  const names = await userNames(payments.flatMap((payment) => [payment.registeredBy, payment.verifiedBy]));
  const person = (id: Types.ObjectId | null) => (id ? { id: id.toString(), name: names.get(id.toString()) ?? "" } : null);
  return payments.map((payment) => {
    const order = orders.get(payment.orderId.toString());
    return {
      id: payment._id.toString(),
      code: payment.code,
      orderId: payment.orderId.toString(),
      orderCode: order?.code ?? "",
      customerName: order?.customerSnapshot.name ?? "",
      type: payment.type,
      method: payment.method,
      amountCents: payment.amountCents.toString(),
      paidAt: payment.paidAt.toISOString().slice(0, 10),
      bankName: payment.bankName,
      bankReference: payment.bankReference,
      proofs: payment.proofFileIds.map((fileId) => ({ fileId: fileId.toString(), url: proofUrl(fileId) })),
      notes: payment.notes,
      status: payment.status,
      registeredBy: person(payment.registeredBy),
      registeredAt: payment.createdAt.toISOString(),
      verifiedBy: person(payment.verifiedBy),
      verifiedAt: payment.verifiedAt?.toISOString() ?? null,
      rejectionReason: payment.rejectionReason
    };
  });
}
