import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { PURCHASE_STATUS_LABELS, type Page, type PendingProcurementView, type PurchaseStatus, type PurchaseView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";

const TABS: Array<{ status: PurchaseStatus | ""; label: string }> = [
  { status: "REQUESTED", label: "Solicitadas" },
  { status: "PARTIALLY_RECEIVED", label: "Recibidas en parte" },
  { status: "RECEIVED", label: "Recibidas" },
  { status: "CANCELLED", label: "Canceladas" }
];

export function PurchaseStatusBadge({ status }: { status: PurchaseStatus }) {
  const tone = status === "RECEIVED" ? "success" : status === "CANCELLED" ? "accent" : "warning";
  return <Badge tone={tone}>{PURCHASE_STATUS_LABELS[status]}</Badge>;
}

export function PurchasesPage() {
  const auth = useAuth();
  const [status, setStatus] = useState<PurchaseStatus | "">("REQUESTED");
  const purchases = useQuery({
    queryKey: ["admin", "purchases", status],
    queryFn: () => http.get<Page<PurchaseView>>(`/api/admin/purchases?limit=100${status ? `&status=${status}` : ""}`)
  });
  const pending = useQuery({ queryKey: ["admin", "purchases", "pending"], queryFn: () => http.get<PendingProcurementView[]>("/api/admin/purchases/pending-order-items") });

  return (
    <>
      <PageHeader
        title="Adquisiciones"
        description="Pedidos al proveedor. Un encargo solo se pide con el adelanto verificado, y nada se da por recibido hasta que lo confirmas."
        actions={auth.can("purchases:write") && <Link to="/admin/adquisiciones/nueva"><Button>Nueva adquisición</Button></Link>}
      />
      {pending.data && pending.data.length > 0 && (
        <Card title={`Encargos por pedir (${pending.data.length})`}>
          <ul className="divide-y divide-line text-sm">
            {pending.data.map((item) => (
              <li key={item.itemId} className="flex flex-wrap items-center gap-3 py-2">
                <span className="flex-1">{item.quantity} × {item.productName}</span>
                <Link to={`/admin/pedidos/${item.orderId}`} className="text-accent">{item.orderCode}</Link>
                <span className="text-muted">{item.customerName}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="my-4 flex flex-wrap gap-1 rounded-md bg-surface p-1 text-xs font-semibold uppercase sm:inline-flex">
        {TABS.map((tab) => (
          <button key={tab.label} type="button" onClick={() => setStatus(tab.status)} className={`rounded px-4 py-2 ${status === tab.status ? "bg-accent" : "text-muted hover:text-paper"}`}>{tab.label}</button>
        ))}
      </div>
      <Card>
        {purchases.isPending && <Spinner />}
        {purchases.error && <Alert>{errorMessage(purchases.error)}</Alert>}
        <ul className="divide-y divide-line text-sm">
          {purchases.data?.items.map((purchase) => (
            <li key={purchase.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-56 flex-1">
                <Link to={`/admin/adquisiciones/${purchase.id}`} className="font-semibold hover:text-accent">{purchase.code}</Link>
                <p className="text-xs text-muted">{purchase.supplier.name} · {purchase.lines.reduce((sum, line) => sum + line.quantity, 0)} u. · {purchase.lines.filter((line) => line.order).length} encargo(s)</p>
              </div>
              <PurchaseStatusBadge status={purchase.status} />
              <span className="text-muted">Llega ~{formatDateTime(purchase.estimatedArrivalAt).split(",")[0]}</span>
              <span className="font-semibold">{formatCents(purchase.totalCostCents)}</span>
            </li>
          ))}
        </ul>
        {purchases.data?.items.length === 0 && <p className="py-6 text-sm text-muted">Sin adquisiciones en este estado.</p>}
      </Card>
    </>
  );
}
