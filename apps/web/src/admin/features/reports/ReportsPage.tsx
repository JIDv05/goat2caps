import { useState } from "react";
import { Link } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { SalesReportView } from "@goat2caps/shared";
import { Alert, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { currentMonth, PeriodFilter, periodQuery, type Period } from "../../../components/ui/PeriodFilter.js";
import { Stat } from "../../../components/ui/Stat.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { formatCents } from "../../../lib/money.js";

export function ReportsPage() {
  const [period, setPeriod] = useState<Period>(currentMonth);
  const report = useQuery({
    queryKey: ["admin", "reports", "sales", period],
    queryFn: () => http.get<SalesReportView>(`/api/admin/reports/sales?${periodQuery(period)}`),
    placeholderData: keepPreviousData
  });
  const data = report.data;
  return (
    <>
      <PageHeader title="Reportes" description="Ventas = pedidos entregados en el periodo. Solicitados = unidades en pedidos registrados, aunque luego se cancelen." />
      <div className="mb-6"><PeriodFilter value={period} onChange={setPeriod} /></div>
      {report.isPending && <Spinner />}
      {report.error && <Alert>{errorMessage(report.error)}</Alert>}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Ventas entregadas" value={formatCents(data.deliveredAmountCents)} note={`${data.deliveredOrders} pedido(s)`} />
            <Stat label="Margen bruto estimado" value={formatCents(data.estimatedGrossMarginCents)} note={data.linesWithoutCost > 0 ? `${data.linesWithoutCost} línea(s) sin costo no se cuentan` : "Precio − costo; no descuenta gastos"} />
            <Stat label="Cobrado" value={formatCents(data.verifiedIncomeCents)} note="Abonos verificados en el periodo" tone="success" />
            <Stat label="Pedidos" value={data.registeredOrders} note={`Registrados · ${data.cancelledOrders} cancelado(s)`} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <Card title="Por producto">
              {data.byProduct.length === 0 ? <p className="text-sm text-muted">Sin movimiento en el periodo.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wider text-muted">
                      <tr><th className="py-2 pr-3 font-semibold">Producto</th><th className="py-2 pr-3 text-right font-semibold">Vendidas</th><th className="py-2 pr-3 text-right font-semibold">Solicitadas</th><th className="py-2 text-right font-semibold">Ventas</th></tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.byProduct.map((row) => (
                        <tr key={row.productId}>
                          <td className="py-2 pr-3"><Link to={`/admin/productos/${row.productId}`} className="hover:text-accent">{row.name}</Link> <span className="text-xs text-muted">{row.code}</span></td>
                          <td className="py-2 pr-3 text-right tabular-nums">{row.delivered}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{row.requested}</td>
                          <td className="py-2 text-right tabular-nums">{formatCents(row.deliveredAmountCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
            <Card title="Entregas por departamento">
              {data.byDepartment.length === 0 ? <p className="text-sm text-muted">Sin entregas en el periodo.</p> : (
                <dl className="space-y-2 text-sm">
                  {data.byDepartment.map((row) => (
                    <div key={row.department} className="flex justify-between gap-3"><dt>{row.department}</dt><dd className="font-semibold tabular-nums">{row.deliveredOrders}</dd></div>
                  ))}
                </dl>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
