import type { CancellationView } from "@goat2caps/shared";
import type { OrderCancellationRecord } from "../../models/index.js";

export function cancellationView(cancellation: OrderCancellationRecord, names: Map<string, string>): CancellationView {
  const nameOf = (id: { toString(): string } | null) => (id ? names.get(id.toString()) ?? null : null);
  return {
    reason: cancellation.reason,
    cancelledAt: cancellation.cancelledAt.toISOString(),
    cancelledBy: nameOf(cancellation.cancelledBy),
    statusAtCancellation: cancellation.statusAtCancellation,
    resolution: cancellation.resolution,
    advancePaidCents: cancellation.advancePaidCents.toString(),
    refundedCents: cancellation.refundedCents.toString(),
    retainedCents: cancellation.retainedCents.toString(),
    notes: cancellation.notes,
    refund: cancellation.refund ? {
      method: cancellation.refund.method,
      paidAt: cancellation.refund.paidAt.toISOString().slice(0, 10),
      bankName: cancellation.refund.bankName,
      bankReference: cancellation.refund.bankReference,
      proofs: cancellation.refund.proofFileIds.map((fileId) => ({ fileId: fileId.toString(), url: `/api/admin/payments/proofs/${fileId.toString()}` }))
    } : null,
    resolvedAt: cancellation.resolvedAt?.toISOString() ?? null,
    resolvedBy: nameOf(cancellation.resolvedBy)
  };
}
