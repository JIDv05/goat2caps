import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Page, PaymentStatus, PaymentView } from "@goat2caps/shared";
import { Alert, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { PaymentCard } from "./PaymentCard.js";

const TABS: Array<{ status: PaymentStatus; label: string }> = [
  { status: "SUBMITTED", label: "Por verificar" },
  { status: "VERIFIED", label: "Verificados" },
  { status: "REJECTED", label: "Rechazados" }
];

export function PaymentsPage() {
  const [status, setStatus] = useState<PaymentStatus>("SUBMITTED");
  const queryClient = useQueryClient();
  const payments = useQuery({
    queryKey: ["admin", "payments", status],
    queryFn: () => http.get<Page<PaymentView>>(`/api/admin/payments?status=${status}&limit=100`)
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "payments"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
  };
  return (
    <>
      <PageHeader title="Pagos" description="Un comprobante enviado no es un pago: solo cuenta cuando se verifica contra el banco." />
      <div className="mb-4 flex flex-wrap gap-1 rounded-md bg-surface p-1 text-xs font-semibold uppercase sm:inline-flex">
        {TABS.map((tab) => (
          <button key={tab.status} type="button" onClick={() => setStatus(tab.status)} className={`rounded px-4 py-2 ${status === tab.status ? "bg-accent" : "text-muted hover:text-paper"}`}>
            {tab.label}{tab.status === status && payments.data ? ` (${payments.data.total})` : ""}
          </button>
        ))}
      </div>
      <Card>
        {payments.isPending && <Spinner />}
        {payments.error && <Alert>{errorMessage(payments.error)}</Alert>}
        <div className="space-y-3">
          {payments.data?.items.map((payment) => <PaymentCard key={payment.id} payment={payment} showOrder onChanged={refresh} />)}
        </div>
        {payments.data?.items.length === 0 && <p className="py-6 text-sm text-muted">{status === "SUBMITTED" ? "No hay abonos pendientes de verificar." : "Sin registros."}</p>}
      </Card>
    </>
  );
}
