import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderSummaryView, type Page } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";
import { OrderStatusBadge } from "./OrderStatusBadge.js";

const LIMIT = 50;

export function OrdersPage() {
  const auth = useAuth();
  const [q, setQ] = useState("");
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(() => {
    const initial = searchParams.get("status") ?? "";
    return (ORDER_STATUSES as readonly string[]).includes(initial) ? initial : "";
  });
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  const orders = useQuery({
    queryKey: ["admin", "orders", params.toString()],
    queryFn: () => http.get<Page<OrderSummaryView>>(`/api/admin/orders?${params.toString()}`),
    placeholderData: keepPreviousData
  });
  const pages = orders.data ? Math.max(1, Math.ceil(orders.data.total / LIMIT)) : 1;
  const control = "rounded-md border border-line bg-ink px-3 py-2 text-sm";

  return (
    <>
      <PageHeader
        title="Pedidos"
        description="Todo pedido lleva 50 % de adelanto sobre las gorras; el saldo (y el envío) se cobra antes de entregar."
        actions={auth.can("orders:write") && <Link to="/admin/pedidos/nuevo"><Button>Nuevo pedido</Button></Link>}
      />
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <input aria-label="Buscar pedido" placeholder="Código o cliente" className={`${control} min-w-56 flex-1`} value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
          <select aria-label="Estado" className={control} value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
            <option value="">Todos los estados</option>
            {ORDER_STATUSES.map((value) => <option key={value} value={value}>{ORDER_STATUS_LABELS[value]}</option>)}
          </select>
        </div>
        {orders.isPending && <Spinner />}
        {orders.error && <Alert>{errorMessage(orders.error)}</Alert>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted">
              <tr><th className="py-2">Pedido</th><th>Cliente</th><th>Estado</th><th className="text-right">Total</th><th className="text-right">Saldo</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {orders.data?.items.map((order) => (
                <tr key={order.id} className="hover:bg-surface-2">
                  <td className="py-3">
                    <Link to={`/admin/pedidos/${order.id}`} className="font-semibold hover:text-accent">{order.code}</Link>
                    <span className="block text-xs text-muted">{formatDateTime(order.createdAt)} · {order.itemCount} u.{order.hasOnDemand && " · encargo"}</span>
                  </td>
                  <td>{order.customerName}</td>
                  <td className="space-x-1">
                    <OrderStatusBadge status={order.status} />
                    {order.pendingVerificationCents !== "0" && <Badge tone="warning">Abono por verificar</Badge>}
                  </td>
                  <td className="text-right">{formatCents(order.totalCents)}</td>
                  <td className="text-right font-semibold">{order.balanceDueCents === "0" || order.status === "CANCELLED" ? "—" : formatCents(order.balanceDueCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {orders.data?.items.length === 0 && <p className="py-6 text-sm text-muted">No hay pedidos con ese filtro.</p>}
        <div className="mt-4 flex items-center justify-between text-sm text-muted">
          <span>{orders.data?.total ?? 0} pedido(s)</span>
          <div className="space-x-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
          </div>
        </div>
      </Card>
    </>
  );
}
