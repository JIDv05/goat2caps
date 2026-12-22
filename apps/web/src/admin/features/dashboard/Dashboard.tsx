import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type { DashboardView } from "@goat2caps/shared";
import { Alert, Card, Spinner } from "../../../components/ui/Feedback.js";
import { Stat } from "../../../components/ui/Stat.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { formatDate } from "../../../lib/dates.js";
import { formatDateTime } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** Indicadores calculados en la API con los datos reales; cada cifra dice qué cuenta. */
export function Dashboard() {
  const dashboard = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => http.get<DashboardView>("/api/admin/dashboard"), refetchInterval: 60_000 });
  if (dashboard.isPending) return <Spinner />;
  if (dashboard.error) return <Alert>{errorMessage(dashboard.error)}</Alert>;
  const data = dashboard.data;
  const monthName = MONTHS[Number(data.month.label.slice(5, 7)) - 1] ?? data.month.label;

  return (
    <div className="space-y-6">
      <section aria-labelledby="dash-today">
        <h2 id="dash-today" className="mb-3 font-display text-xl uppercase tracking-wide">Hoy · {formatDate(data.today.date)}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Cobrado hoy" value={formatCents(data.today.verifiedIncomeCents)} note="Abonos verificados hoy" tone="success" />
          <Stat label="Entregado hoy" value={formatCents(data.today.deliveredAmountCents)} note={`${data.today.deliveredOrders} pedido(s) entregado(s)`} />
          <Stat label="Pedidos nuevos" value={data.today.newOrders} note="Registrados hoy" />
          <Stat label="Abonos por verificar" value={data.money.paymentsToVerify} note={`${formatCents(data.money.pendingVerificationCents)} en comprobantes`} tone={data.money.paymentsToVerify > 0 ? "warning" : "neutral"} />
        </div>
      </section>

      <section aria-labelledby="dash-month">
        <h2 id="dash-month" className="mb-3 font-display text-xl uppercase tracking-wide">Mes de {monthName}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Cobrado en el mes" value={formatCents(data.month.verifiedIncomeCents)} note={`${formatCents(data.month.depositsVerifiedCents)} como primer abono (adelanto) de su pedido`} tone="success" />
          <Stat label="Ventas entregadas" value={formatCents(data.month.deliveredAmountCents)} note={`${data.month.deliveredOrders} pedido(s) entregado(s) en el mes`} />
          <Stat
            label="Margen bruto estimado"
            value={formatCents(data.month.estimatedGrossMarginCents)}
            note={data.month.linesWithoutCost > 0 ? `Precio − costo conocido. ${data.month.linesWithoutCost} línea(s) sin costo no se cuentan.` : "Precio − costo de lo entregado. No descuenta gastos."}
          />
          <Stat label="Cancelaciones" value={data.month.cancellations} note="Pedidos cancelados en el mes" tone={data.month.cancellations > 0 ? "accent" : "neutral"} />
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Card title="Pedidos ahora">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Row label="Esperando adelanto" value={data.orders.awaitingDeposit} to="/admin/pedidos?status=REGISTERED" />
            <Row label="En proceso" value={data.orders.inProgress} to="/admin/pedidos" />
            <Row label="Con encargos" value={data.orders.withOnDemand} />
            <Row label="Esperando saldo" value={data.orders.awaitingBalance} to="/admin/pedidos?status=AWAITING_BALANCE" />
            <Row label="Listos para entregar" value={data.orders.readyForDelivery} to="/admin/pedidos?status=READY_FOR_DELIVERY" />
            <Row label="Saldo por cobrar" value={formatCents(data.money.customerBalancesCents)} />
          </dl>
        </Card>
        <Card title="Inventario">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Row label="Productos con stock" value={data.inventory.productsInStock} to="/admin/inventario" />
            <Row label="Unidades disponibles" value={data.inventory.unitsAvailable} />
            <Row label="Unidades apartadas" value={data.inventory.unitsReserved} />
          </dl>
        </Card>
        <TopList title="Más vendidos del mes" note="Unidades en pedidos entregados" items={data.topDelivered} />
        <TopList title="Más solicitados del mes" note="Unidades en pedidos registrados (incluye cancelados)" items={data.topRequested} />
      </div>
      <p className="text-xs text-muted">Actualizado: {formatDateTime(data.generatedAt)} (hora de Honduras)</p>
    </div>
  );
}

function Row({ label, value, to }: { label: string; value: string | number; to?: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted">{label}</dt>
      <dd className="font-display text-xl tabular-nums">{to ? <Link to={to} className="hover:text-accent">{value}</Link> : value}</dd>
    </div>
  );
}

function TopList({ title, note, items }: { title: string; note: string; items: DashboardView["topDelivered"] }) {
  return (
    <Card title={title}>
      <p className="-mt-2 mb-3 text-xs text-muted">{note}</p>
      {items.length === 0 ? <p className="text-sm text-muted">Sin datos en el mes.</p> : (
        <ol className="space-y-2 text-sm">
          {items.map((item, index) => (
            <li key={item.productId} className="flex items-center gap-3">
              <span className="w-5 text-muted tabular-nums">{index + 1}.</span>
              <Link to={`/admin/productos/${item.productId}`} className="min-w-0 flex-1 truncate hover:text-accent">{item.name}</Link>
              <span className="font-semibold tabular-nums">{item.quantity}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
