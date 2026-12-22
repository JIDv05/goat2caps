import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { HONDURAS_DEPARTMENTS, type DeliveryType, type OrderView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { formatPhone } from "../../../lib/format.js";
import { centsToInput } from "../../../lib/money.js";

export function NewDeliveryForm({ order, onDone }: { order: OrderView; onDone: () => void }) {
  const [type, setType] = useState<DeliveryType>("LOCAL");
  const create = useMutation({ mutationFn: (body: Record<string, unknown>) => http.post(`/api/admin/orders/${order.id}/deliveries`, body), onSuccess: onDone });
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const base = { type, recipientName: text("recipientName"), recipientPhone: text("recipientPhone"), address: text("address"), notes: text("notes") };
    create.mutate(type === "LOCAL"
      ? { ...base, meetingPoint: text("meetingPoint"), ...(text("scheduledAt") ? { scheduledAt: text("scheduledAt") } : {}) }
      : { ...base, department: text("department"), municipality: text("municipality"), carrier: text("carrier"), trackingNumber: text("trackingNumber"), shippingCost: text("shippingCost") });
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {create.error && <Alert>{errorMessage(create.error)}</Alert>}
      <div className="flex gap-1 rounded-md bg-ink p-1 text-xs font-semibold uppercase sm:inline-flex">
        {(["LOCAL", "NATIONAL"] as const).map((value) => (
          <button key={value} type="button" onClick={() => setType(value)} className={`rounded px-4 py-2 ${type === value ? "bg-accent" : "text-muted"}`}>{value === "LOCAL" ? "Local" : "Nacional"}</button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Recibe" name="recipientName" defaultValue={order.customer.name} required />
        <TextField label="Teléfono" name="recipientPhone" defaultValue={formatPhone(order.customer.phone)} required />
        {type === "LOCAL" ? (
          <>
            <TextField label="Punto de encuentro" name="meetingPoint" />
            <TextField label="Dirección" name="address" hint="Punto de encuentro o dirección" />
            <TextField label="Fecha y hora" name="scheduledAt" type="datetime-local" />
          </>
        ) : (
          <>
            <SelectField label="Departamento" name="department" required defaultValue="">
              <option value="" disabled>Elige</option>
              {HONDURAS_DEPARTMENTS.map((name) => <option key={name} value={name}>{name}</option>)}
            </SelectField>
            <TextField label="Municipio" name="municipality" required />
            <TextField label="Dirección" name="address" required />
            <TextField label="Empresa de transporte" name="carrier" required />
            <TextField label="Número de guía" name="trackingNumber" hint="Puedes agregarlo al despachar" />
            <TextField label="Costo de envío (L)" name="shippingCost" defaultValue={centsToInput(order.shippingCents === "0" ? null : order.shippingCents)} hint="Lo paga el cliente con el saldo" />
          </>
        )}
        <TextField label="Notas" name="notes" />
      </div>
      <Button type="submit" disabled={create.isPending}>Programar entrega</Button>
    </form>
  );
}
