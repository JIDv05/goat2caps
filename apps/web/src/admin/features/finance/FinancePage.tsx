import { useState } from "react";
import { Link } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FINANCIAL_MOVEMENT_LABELS, FINANCIAL_MOVEMENT_TYPE_VALUES, type FinanceSummaryView, type FinancialMovementTypeValue, type FinancialMovementView, type Page } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { SelectField } from "../../../components/ui/Field.js";
import { currentMonth, PeriodFilter, periodQuery, type Period } from "../../../components/ui/PeriodFilter.js";
import { Stat } from "../../../components/ui/Stat.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { formatDateTime } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";

const LIMIT = 50;

export function FinancePage() {
  const [period, setPeriod] = useState<Period>(currentMonth);
  const summary = useQuery({
    queryKey: ["admin", "finance", "summary", period],
    queryFn: () => http.get<FinanceSummaryView>(`/api/admin/finance/summary?${periodQuery(period)}`),
    placeholderData: keepPreviousData
  });
  return (
    <>
      <PageHeader title="Finanzas" description="Caja según el libro: solo dinero verificado o pagado. Las anulaciones restan de lo que anulan." />
      <div className="mb-6"><PeriodFilter value={period} onChange={setPeriod} /></div>
      {summary.isPending && <Spinner />}
      {summary.error && <Alert>{errorMessage(summary.error)}</Alert>}
      {summary.data && <Summary data={summary.data} />}
      <Ledger period={period} />
    </>
  );
}

function Summary({ data }: { data: FinanceSummaryView }) {
  const net = BigInt(data.netCents);
  return (
    <div className="mb-6 space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Abonos de clientes" value={formatCents(data.customerPaymentsInCents)} note="Verificados en el periodo" tone="success" />
        <Stat label="Devoluciones" value={formatCents(data.customerRefundsOutCents)} note="Por cancelaciones" />
        <Stat label="Pagos a proveedores" value={formatCents(data.supplierPaymentsOutCents)} note="Registrados en el periodo" />
        <Stat label="Gastos" value={formatCents(data.expensesOutCents)} note="Sin anulados" />
        <Stat label="Flujo neto" value={formatCents(data.netCents)} note="Entradas − salidas" tone={net < 0n ? "accent" : "success"} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Card title="Pendiente hoy">
          <p className="-mt-2 mb-3 text-xs text-muted">Fotografía del momento, no depende del periodo.</p>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt>Saldos por cobrar a clientes</dt><dd className="font-semibold tabular-nums">{formatCents(data.outstanding.customerBalancesCents)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Comprobantes sin verificar</dt><dd className="font-semibold tabular-nums">{formatCents(data.outstanding.pendingVerificationCents)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Por pagar a proveedores</dt><dd className="font-semibold tabular-nums">{formatCents(data.outstanding.supplierPayablesCents)}</dd></div>
          </dl>
        </Card>
        <Card title="Gastos por categoría">
          {data.expensesByCategory.length === 0 ? <p className="text-sm text-muted">Sin gastos en el periodo.</p> : (
            <dl className="space-y-2 text-sm">
              {data.expensesByCategory.map((row) => (
                <div key={row.category} className="flex justify-between gap-3"><dt>{row.category}</dt><dd className="font-semibold tabular-nums">{formatCents(row.amountCents)}</dd></div>
              ))}
            </dl>
          )}
        </Card>
      </div>
    </div>
  );
}

function Ledger({ period }: { period: Period }) {
  const [type, setType] = useState<FinancialMovementTypeValue | "">("");
  const [page, setPage] = useState(1);
  const params = `${periodQuery(period)}&page=${page}&limit=${LIMIT}${type ? `&type=${type}` : ""}`;
  const movements = useQuery({
    queryKey: ["admin", "finance", "movements", params],
    queryFn: () => http.get<Page<FinancialMovementView>>(`/api/admin/finance/movements?${params}`),
    placeholderData: keepPreviousData
  });
  const pages = movements.data ? Math.max(1, Math.ceil(movements.data.total / LIMIT)) : 1;
  return (
    <Card title="Libro de movimientos" actions={
      <SelectField label="Tipo" value={type} onChange={(event) => { setPage(1); setType(event.target.value as FinancialMovementTypeValue | ""); }}>
        <option value="">Todos</option>
        {FINANCIAL_MOVEMENT_TYPE_VALUES.map((value) => <option key={value} value={value}>{FINANCIAL_MOVEMENT_LABELS[value]}</option>)}
      </SelectField>
    }>
      {movements.isPending && <Spinner />}
      {movements.error && <Alert>{errorMessage(movements.error)}</Alert>}
      <ul className="divide-y divide-line text-sm">
        {movements.data?.items.map((movement) => <MovementRow key={movement.id} movement={movement} />)}
      </ul>
      {movements.data?.items.length === 0 && <p className="py-6 text-sm text-muted">Sin movimientos en el periodo.</p>}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
          <span className="text-muted">{page} / {pages}</span>
          <Button variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </div>
      )}
    </Card>
  );
}

function MovementRow({ movement }: { movement: FinancialMovementView }) {
  const incoming = movement.direction === "IN";
  const link = movement.links.orderId ? `/admin/pedidos/${movement.links.orderId}` : movement.links.purchaseId ? `/admin/adquisiciones/${movement.links.purchaseId}` : movement.links.expenseId ? "/admin/gastos" : null;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-48 flex-1">
        <p className={movement.reversed ? "text-muted line-through" : ""}>{link ? <Link to={link} className="hover:text-accent">{movement.description}</Link> : movement.description}</p>
        <p className="text-xs text-muted">{formatDateTime(movement.occurredAt)} · {FINANCIAL_MOVEMENT_LABELS[movement.type]}{movement.recordedBy && ` · ${movement.recordedBy}`}</p>
      </div>
      {movement.reversed && <Badge>Anulado</Badge>}
      <span className={`font-semibold tabular-nums ${incoming ? "text-success" : "text-paper"}`}>{incoming ? "+" : "−"} {formatCents(movement.amountCents)}</span>
    </li>
  );
}
