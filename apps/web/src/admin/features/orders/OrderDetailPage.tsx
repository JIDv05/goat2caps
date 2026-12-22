import { useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ORDER_STATUS_LABELS, formatLempiras, type OrderView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime, formatPhone } from "../../../lib/format.js";
import { centsToInput, formatCents } from "../../../lib/money.js";
import { whatsappLink } from "../../../lib/whatsapp.js";
import { DeliveryCard } from "../deliveries/DeliveryCard.js";
import { NewDeliveryForm } from "../deliveries/NewDeliveryForm.js";
import { PaymentCard } from "../payments/PaymentCard.js";
import { CancelOrderCard, CancellationSummary } from "./CancellationPanel.js";
import { OrderStatusBadge } from "./OrderStatusBadge.js";
import { RegisterPaymentForm } from "./RegisterPaymentForm.js";

const NEXT_STEP: Partial<Record<OrderView["status"], string>> = {
  REGISTERED: "Registra y verifica el adelanto del 50 % para confirmar el pedido.",
  CONFIRMED: "Adelanto verificado. Falta que llegue lo encargado al proveedor.",
  IN_ACQUISITION: "Esperando la mercadería del proveedor.",
  AWAITING_BALANCE: "Todo está disponible: cobra el saldo antes de coordinar la entrega.",
  READY_FOR_DELIVERY: "Pagado por completo: se puede coordinar la entrega.",
  IN_DELIVERY: "En camino al cliente.",
  DELIVERED: "Entregado.",
  CANCELLED: "Pedido cancelado."
};

export function OrderDetailPage() {
  const { id } = useParams();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const order = useQuery({ queryKey: ["admin", "orders", "detail", id], queryFn: () => http.get<OrderView>(`/api/admin/orders/${id}`) });
  const [paying, setPaying] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const refresh = () => {
    for (const key of ["orders", "payments", "deliveries", "inventory", "purchases"]) void queryClient.invalidateQueries({ queryKey: ["admin", key] });
  };

  if (order.isPending) return <Spinner />;
  if (order.error) return <Alert>{errorMessage(order.error)}</Alert>;
  const data = order.data;
  const remainingToRegister = BigInt(data.totalCents) - BigInt(data.paidVerifiedCents) - BigInt(data.pendingVerificationCents);
  const depositMissing = BigInt(data.depositRequiredCents) - BigInt(data.paidVerifiedCents) - BigInt(data.pendingVerificationCents);
  const suggested = data.depositVerifiedAt === null && depositMissing > 0n ? depositMissing : remainingToRegister;
  const closed = data.status === "CANCELLED" || data.status === "DELIVERED";
  const reminder = `Hola ${data.customer.name}, tu pedido ${data.code} de GOAT2CAPS está listo. El saldo pendiente es ${formatLempiras(BigInt(data.balanceDueCents))}. Al confirmarlo coordinamos la entrega.`;

  return (
    <>
      <PageHeader
        title={data.code}
        description={`${data.customer.name} · registrado ${formatDateTime(data.createdAt)}`}
        actions={<Link to="/admin/pedidos" className="text-sm font-semibold uppercase text-muted hover:text-paper">← Pedidos</Link>}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-center gap-3">
              <OrderStatusBadge status={data.status} />
              <p className="text-sm text-muted">{NEXT_STEP[data.status] ?? ""}</p>
            </div>
          </Card>
          <Card title="Productos">
            <ul className="divide-y divide-line text-sm">
              {data.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-48 flex-1">
                    <p className="font-semibold">{item.name}</p>
                    <p className="text-xs text-muted">{item.brandName} · {item.code} · {item.quantity} × {formatCents(item.unitPriceCents)}</p>
                  </div>
                  {item.fulfillment === "STOCK"
                    ? <Badge tone={item.stockReserved ? "success" : "neutral"}>{item.stockReserved ? "Apartado de stock" : "Stock"}</Badge>
                    : <Badge tone={item.procurementStatus === "RECEIVED" ? "success" : "warning"}>{item.procurementStatus === "RECEIVED" ? "Encargo recibido" : item.procurementStatus === "REQUESTED" ? `Solicitado · llega ~${item.estimatedArrivalAt ? formatDateTime(item.estimatedArrivalAt).split(",")[0] : ""}` : "Por encargar"}</Badge>}
                  {item.purchaseId && <Link to={`/admin/adquisiciones/${item.purchaseId}`} className="text-xs text-accent">Ver adquisición</Link>}
                  <span className="font-semibold">{formatCents(item.lineTotalCents)}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card
            title="Abonos"
            actions={!closed && remainingToRegister > 0n && auth.can("payments:register") && (
              <Button variant={paying ? "ghost" : "primary"} onClick={() => setPaying(!paying)}>{paying ? "Cerrar" : "Registrar abono"}</Button>
            )}
          >
            {paying && <div className="mb-5 rounded-lg border border-line p-4"><RegisterPaymentForm orderId={data.id} suggestedCents={suggested.toString()} onDone={() => { setPaying(false); refresh(); }} /></div>}
            <div className="space-y-3">
              {data.payments.map((payment) => <PaymentCard key={payment.id} payment={payment} onChanged={refresh} />)}
            </div>
            {data.payments.length === 0 && <p className="text-sm text-muted">Sin abonos todavía.</p>}
          </Card>
          {(data.deliveries.length > 0 || data.status === "READY_FOR_DELIVERY") && (
            <Card
              title="Entrega"
              actions={data.status === "READY_FOR_DELIVERY" && !data.deliveries.some((delivery) => ["SCHEDULED", "IN_TRANSIT", "FAILED"].includes(delivery.status)) && auth.can("deliveries:write") && (
                <Button variant={scheduling ? "ghost" : "primary"} onClick={() => setScheduling(!scheduling)}>{scheduling ? "Cerrar" : "Programar entrega"}</Button>
              )}
            >
              {scheduling && <div className="mb-5 rounded-lg border border-line p-4"><NewDeliveryForm order={data} onDone={() => { setScheduling(false); refresh(); }} /></div>}
              <div className="space-y-3">{data.deliveries.map((delivery) => <DeliveryCard key={delivery.id} delivery={delivery} onChanged={refresh} />)}</div>
            </Card>
          )}
          <Card title="Historial">
            <ol className="space-y-2 text-sm">
              {data.statusHistory.map((entry, index) => (
                <li key={index} className="text-muted">
                  {formatDateTime(entry.at)} · <span className="text-paper">{ORDER_STATUS_LABELS[entry.to]}</span>{entry.by && ` · ${entry.by}`}
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Importes">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Gorras</dt><dd>{formatCents(data.subtotalCents)}</dd></div>
              <ShippingRow order={data} onSaved={refresh} canEdit={auth.can("orders:write") && !closed && data.status !== "IN_DELIVERY"} />
              <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{formatCents(data.totalCents)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Adelanto requerido</dt><dd>{formatCents(data.depositRequiredCents)}</dd></div>
              <div className="flex justify-between text-success"><dt>Pagado (verificado)</dt><dd>{formatCents(data.paidVerifiedCents)}</dd></div>
              {data.pendingVerificationCents !== "0" && <div className="flex justify-between text-warning"><dt>Por verificar</dt><dd>{formatCents(data.pendingVerificationCents)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-2">
                <dt className="font-semibold">Saldo</dt>
                {data.status === "CANCELLED"
                  ? <dd className="text-sm text-muted">No se cobra (cancelado)</dd>
                  : <dd className="font-display text-2xl text-accent">{formatCents(data.balanceDueCents)}</dd>}
              </div>
            </dl>
          </Card>
          {data.cancellation && <CancellationSummary order={data} onDone={refresh} />}
          <Card title="Cliente">
            <p className="font-semibold">{data.customer.name}</p>
            <p className="text-sm text-muted">{data.customer.code} · {formatPhone(data.customer.phone)}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <a href={whatsappLink(data.customer.whatsapp ?? data.customer.phone)} target="_blank" rel="noreferrer" className="font-semibold text-success">Abrir WhatsApp</a>
              {data.status === "AWAITING_BALANCE" && (
                <a href={whatsappLink(data.customer.whatsapp ?? data.customer.phone, reminder)} target="_blank" rel="noreferrer" className="font-semibold text-accent">Recordar saldo</a>
              )}
            </div>
            {data.notes && <p className="mt-3 text-sm text-muted">{data.notes}</p>}
          </Card>
          {!closed && data.status !== "IN_DELIVERY" && auth.can("orders:cancel") && <CancelOrderCard order={data} onDone={refresh} />}
        </div>
      </div>
    </>
  );
}

function ShippingRow({ order, canEdit, onSaved }: { order: OrderView; canEdit: boolean; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(centsToInput(order.shippingCents === "0" ? null : order.shippingCents));
  const save = useMutation({
    mutationFn: () => http.patch<OrderView>(`/api/admin/orders/${order.id}/shipping`, { shipping: value }),
    onSuccess: () => { setEditing(false); onSaved(); }
  });
  if (editing) {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <input aria-label="Costo de envío" value={value} onChange={(event) => setValue(event.target.value)} placeholder="0.00" className="w-28 rounded border border-line bg-ink px-2 py-1" inputMode="decimal" />
          <Button onClick={() => save.mutate()} disabled={save.isPending}>Guardar</Button>
        </div>
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
      </div>
    );
  }
  return (
    <div className="flex justify-between">
      <dt className="text-muted">Envío {canEdit && <button type="button" className="ml-1 text-xs text-accent" onClick={() => setEditing(true)}>editar</button>}</dt>
      <dd>{formatCents(order.shippingCents)}</dd>
    </div>
  );
}
