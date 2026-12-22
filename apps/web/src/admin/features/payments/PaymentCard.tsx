import { useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { PAYMENT_METHOD_LABELS, type PaymentView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";
import { PaymentStatusBadge } from "../orders/OrderStatusBadge.js";

/**
 * Un abono con su comprobante. Verificar o rechazar llama a la API, que valida el permiso y que el
 * abono siga pendiente; la web nunca marca un pago como verificado por su cuenta.
 */
export function PaymentCard({ payment, showOrder, onChanged }: { payment: PaymentView; showOrder?: boolean; onChanged: () => void }) {
  const auth = useAuth();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const verify = useMutation({ mutationFn: () => http.post(`/api/admin/payments/${payment.id}/verify`), onSuccess: onChanged });
  const reject = useMutation({ mutationFn: () => http.post(`/api/admin/payments/${payment.id}/reject`, { reason }), onSuccess: onChanged });
  const pending = payment.status === "SUBMITTED";

  return (
    <article className={`rounded-lg border p-4 text-sm ${pending ? "border-warning/50" : "border-line"} bg-ink`}>
      <header className="flex flex-wrap items-center gap-3">
        <span className="font-display text-2xl">{formatCents(payment.amountCents)}</span>
        <PaymentStatusBadge status={payment.status} />
        <span className="text-xs uppercase tracking-wider text-muted">{payment.type === "DEPOSIT" ? "Adelanto" : "Saldo"} · {payment.code}</span>
        {showOrder && <Link to={`/admin/pedidos/${payment.orderId}`} className="ml-auto text-accent">{payment.orderCode} · {payment.customerName}</Link>}
      </header>
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs text-muted sm:grid-cols-2">
        <div>{PAYMENT_METHOD_LABELS[payment.method]}{payment.bankName && ` · ${payment.bankName}`}{payment.bankReference && ` · Ref. ${payment.bankReference}`}</div>
        <div>Pagado el {payment.paidAt} · registrado {formatDateTime(payment.registeredAt)}{payment.registeredBy && ` por ${payment.registeredBy.name}`}</div>
        {payment.verifiedAt && <div className="sm:col-span-2">{payment.status === "VERIFIED" ? "Verificado" : "Rechazado"} {formatDateTime(payment.verifiedAt)}{payment.verifiedBy && ` por ${payment.verifiedBy.name}`}</div>}
        {payment.rejectionReason && <div className="text-accent sm:col-span-2">Motivo: {payment.rejectionReason}</div>}
        {payment.notes && <div className="sm:col-span-2">{payment.notes}</div>}
      </dl>
      {payment.proofs.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {payment.proofs.map((proof, index) => (
            <a key={proof.fileId} href={proof.url} target="_blank" rel="noreferrer" className="rounded border border-line px-3 py-1 text-xs font-semibold uppercase hover:border-accent">
              Ver comprobante {payment.proofs.length > 1 ? index + 1 : ""}
            </a>
          ))}
        </div>
      )}
      {(verify.error || reject.error) && <div className="mt-3"><Alert>{errorMessage(verify.error ?? reject.error)}</Alert></div>}
      {pending && auth.can("payments:verify") && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-muted">Compara el comprobante con el estado de cuenta del banco antes de verificar.</p>
          {rejecting ? (
            <div className="flex flex-wrap gap-2">
              <input aria-label="Motivo del rechazo" placeholder="Motivo (obligatorio)" value={reason} onChange={(event) => setReason(event.target.value)} className="min-w-56 flex-1 rounded-md border border-line bg-surface px-3 py-2" />
              <Button variant="danger" disabled={reason.trim().length < 5 || reject.isPending} onClick={() => reject.mutate()}>Rechazar abono</Button>
              <Button variant="ghost" onClick={() => setRejecting(false)}>Cancelar</Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button disabled={verify.isPending} onClick={() => verify.mutate()}>Verificar</Button>
              <Button variant="danger" onClick={() => setRejecting(true)}>Rechazar</Button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
