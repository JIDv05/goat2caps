import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { CANCELLATION_RESOLUTION_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type FileView, type OrderView, type PaymentMethod } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Card } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { ProofUpload } from "../../../components/ui/ProofUpload.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";

/** Cancelar un pedido y, después, registrar a mano lo negociado con el cliente (RN-08). */
export function CancelOrderCard({ order, onDone }: { order: OrderView; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const cancel = useMutation({ mutationFn: () => http.post(`/api/admin/orders/${order.id}/cancel`, { reason }), onSuccess: onDone });
  if (!open) return <Button variant="danger" onClick={() => setOpen(true)}>Cancelar pedido</Button>;
  return (
    <Card title="Cancelar pedido">
      <div className="space-y-3 text-sm">
        <p className="text-muted">Se liberan las gorras apartadas. El dinero no se devuelve ni se retiene solo: después registras lo que acuerden por WhatsApp.</p>
        <TextField label="Motivo" value={reason} onChange={(event) => setReason(event.target.value)} />
        {cancel.error && <Alert>{errorMessage(cancel.error)}</Alert>}
        <div className="flex gap-2">
          <Button variant="danger" disabled={reason.trim().length < 5 || cancel.isPending} onClick={() => cancel.mutate()}>Confirmar cancelación</Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>Volver</Button>
        </div>
      </div>
    </Card>
  );
}

export function CancellationSummary({ order, onDone }: { order: OrderView; onDone: () => void }) {
  const auth = useAuth();
  const cancellation = order.cancellation!;
  return (
    <Card title="Cancelación">
      <dl className="space-y-1 text-sm">
        <div><dt className="inline text-muted">Motivo: </dt><dd className="inline">{cancellation.reason}</dd></div>
        <div className="text-muted">{formatDateTime(cancellation.cancelledAt)}{cancellation.cancelledBy && ` · ${cancellation.cancelledBy}`}</div>
        <div><dt className="inline text-muted">Resolución: </dt><dd className="inline font-semibold">{CANCELLATION_RESOLUTION_LABELS[cancellation.resolution]}</dd></div>
        {cancellation.resolvedAt && (
          <>
            <div className="flex justify-between"><dt className="text-muted">Pagado</dt><dd>{formatCents(cancellation.advancePaidCents)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Devuelto</dt><dd>{formatCents(cancellation.refundedCents)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Retenido</dt><dd>{formatCents(cancellation.retainedCents)}</dd></div>
            <p className="pt-2 text-muted">{cancellation.notes}</p>
            {cancellation.refund?.proofs.map((proof, index) => <a key={proof.fileId} href={proof.url} target="_blank" rel="noreferrer" className="block text-accent">Comprobante de devolución {index + 1}</a>)}
          </>
        )}
      </dl>
      {!cancellation.resolvedAt && auth.can("payments:refund") && <ResolveForm order={order} onDone={onDone} />}
    </Card>
  );
}

function ResolveForm({ order, onDone }: { order: OrderView; onDone: () => void }) {
  const [refund, setRefund] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [proofs, setProofs] = useState<FileView[]>([]);
  const resolve = useMutation({ mutationFn: (body: Record<string, unknown>) => http.post(`/api/admin/orders/${order.id}/cancellation/resolve`, body), onSuccess: onDone });
  const refunding = refund.trim() !== "" && refund.trim() !== "0";
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    resolve.mutate({
      refundAmount: refund, notes: text("notes"),
      ...(refunding ? { refund: { method, paidAt: text("paidAt"), bankName: text("bankName"), bankReference: text("bankReference"), proofFileIds: proofs.map((proof) => proof.id) } } : {})
    });
  }
  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3 border-t border-line pt-4">
      <p className="text-sm">Pagado y verificado: <strong>{formatCents(order.paidVerifiedCents)}</strong>. Registra lo acordado; el resto queda retenido.</p>
      {resolve.error && <Alert>{errorMessage(resolve.error)}</Alert>}
      <TextField label="Monto devuelto (L)" value={refund} onChange={(event) => setRefund(event.target.value)} hint="Vacío o 0 = no se devuelve nada" inputMode="decimal" />
      {refunding && (
        <>
          <SelectField label="Cómo se devolvió" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{PAYMENT_METHOD_LABELS[value]}</option>)}
          </SelectField>
          <TextField label="Fecha" name="paidAt" type="date" required />
          <TextField label="Banco" name="bankName" />
          <TextField label="Referencia" name="bankReference" />
          <ProofUpload endpoint="/api/admin/payments/proofs" files={proofs} onChange={setProofs} />
        </>
      )}
      <TextField label="Qué se acordó" name="notes" required />
      <Button type="submit" disabled={resolve.isPending}>Registrar resolución</Button>
    </form>
  );
}
