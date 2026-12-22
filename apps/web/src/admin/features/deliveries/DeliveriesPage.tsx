import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DELIVERY_STATUS_LABELS, type DeliveryStatus, type DeliveryView, type Page } from "@goat2caps/shared";
import { Alert, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { DeliveryCard } from "./DeliveryCard.js";

const TABS: DeliveryStatus[] = ["SCHEDULED", "IN_TRANSIT", "FAILED", "DELIVERED", "CANCELLED"];

export function DeliveriesPage() {
  const [status, setStatus] = useState<DeliveryStatus>("SCHEDULED");
  const queryClient = useQueryClient();
  const deliveries = useQuery({ queryKey: ["admin", "deliveries", status], queryFn: () => http.get<Page<DeliveryView>>(`/api/admin/deliveries?status=${status}&limit=100`) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "deliveries"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
  };
  return (
    <>
      <PageHeader title="Entregas" description="Se programan desde el pedido cuando está pagado por completo. Ninguna entrega se despacha ni se cierra con saldo pendiente." />
      <div className="mb-4 flex flex-wrap gap-1 rounded-md bg-surface p-1 text-xs font-semibold uppercase sm:inline-flex">
        {TABS.map((tab) => (
          <button key={tab} type="button" onClick={() => setStatus(tab)} className={`rounded px-4 py-2 ${status === tab ? "bg-accent" : "text-muted hover:text-paper"}`}>{DELIVERY_STATUS_LABELS[tab]}</button>
        ))}
      </div>
      <Card>
        {deliveries.isPending && <Spinner />}
        {deliveries.error && <Alert>{errorMessage(deliveries.error)}</Alert>}
        <div className="space-y-3">{deliveries.data?.items.map((delivery) => <DeliveryCard key={delivery.id} delivery={delivery} showOrder onChanged={refresh} />)}</div>
        {deliveries.data?.items.length === 0 && <p className="py-6 text-sm text-muted">Sin entregas en este estado.</p>}
      </Card>
    </>
  );
}
