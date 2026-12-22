import { useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { DELIVERY_STATUS_LABELS, type DeliveryView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime, formatPhone } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";

/** Una entrega con sus acciones. La API exige saldo cero para despachar y para cerrar (RN-03). */
export function DeliveryCard({ delivery, showOrder, onChanged }: { delivery: DeliveryView; showOrder?: boolean; onChanged: () => void }) {
  const auth = useAuth();
  const [reasonFor, setReasonFor] = useState<"fail" | "cancel" | null>(null);
  const [reason, setReason] = useState("");
  const [tracking, setTracking] = useState(delivery.trackingNumber);
  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: Record<string, unknown> }) => http.post(`/api/admin/deliveries/${delivery.id}/${path}`, body ?? {}),
    onSuccess: () => { setReasonFor(null); setReason(""); onChanged(); }
  });
  const tone = delivery.status === "DELIVERED" ? "success" : delivery.status === "FAILED" || delivery.status === "CANCELLED" ? "accent" : "warning";
  const canWrite = auth.can("deliveries:write");

  return (
    <article className="rounded-lg border border-line bg-ink p-4 text-sm">
      <header className="flex flex-wrap items-center gap-3">
        <span className="font-semibold">{delivery.code}</span>
        <Badge tone={tone}>{DELIVERY_STATUS_LABELS[delivery.status]}</Badge>
        <span className="text-xs uppercase text-muted">{delivery.type === "LOCAL" ? "Local" : "Nacional"}</span>
        {showOrder && <Link to={`/admin/pedidos/${delivery.orderId}`} className="ml-auto text-accent">{delivery.orderCode}</Link>}
      </header>
      <p className="mt-2">{delivery.recipientName} · {formatPhone(delivery.recipientPhone)}</p>
      <p className="text-xs text-muted">
        {delivery.type === "LOCAL"
          ? [delivery.meetingPoint, delivery.address, delivery.scheduledAt && formatDateTime(delivery.scheduledAt)].filter(Boolean).join(" · ")
          : `${delivery.address}, ${delivery.municipality}, ${delivery.department} · ${delivery.carrier}${delivery.trackingNumber ? ` · guía ${delivery.trackingNumber}` : ""} · envío ${formatCents(delivery.shippingCostCents)}`}
      </p>
      {delivery.history.at(-1)?.reason && <p className="mt-1 text-xs text-accent">{delivery.history.at(-1)?.reason}</p>}
      {action.error && <div className="mt-3"><Alert>{errorMessage(action.error)}</Alert></div>}
      {canWrite && ["SCHEDULED", "IN_TRANSIT", "FAILED"].includes(delivery.status) && (
        <div className="mt-3 space-y-2">
          {reasonFor ? (
            <div className="flex flex-wrap gap-2">
              <input aria-label="Motivo" placeholder="Motivo (obligatorio)" value={reason} onChange={(event) => setReason(event.target.value)} className="min-w-56 flex-1 rounded-md border border-line bg-surface px-3 py-2" />
              <Button variant="danger" disabled={reason.trim().length < 5 || action.isPending} onClick={() => action.mutate({ path: reasonFor, body: { reason } })}>
                {reasonFor === "fail" ? "Marcar no entregada" : "Cancelar entrega"}
              </Button>
              <Button variant="ghost" onClick={() => setReasonFor(null)}>Volver</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {(delivery.status === "SCHEDULED" || delivery.status === "FAILED") && (
                <>
                  {delivery.type === "NATIONAL" && <input aria-label="Número de guía" placeholder="Número de guía" value={tracking} onChange={(event) => setTracking(event.target.value)} className="w-40 rounded-md border border-line bg-surface px-3 py-2" />}
                  <Button disabled={action.isPending} onClick={() => action.mutate({ path: "dispatch", body: tracking ? { trackingNumber: tracking } : {} })}>Despachar</Button>
                </>
              )}
              {delivery.status === "IN_TRANSIT" && (
                <>
                  <Button disabled={action.isPending} onClick={() => action.mutate({ path: "complete" })}>Confirmar entregada</Button>
                  <Button variant="secondary" onClick={() => setReasonFor("fail")}>No se pudo entregar</Button>
                </>
              )}
              <Button variant="ghost" onClick={() => setReasonFor("cancel")}>Cancelar</Button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
