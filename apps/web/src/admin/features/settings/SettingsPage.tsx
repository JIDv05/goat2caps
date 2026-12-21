import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { phoneProblem, type SettingsView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Card, Notice, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { formatDateTime, formatPhone } from "../../../lib/format.js";

const SETTINGS_KEY = ["admin", "settings"] as const;

export function SettingsPage() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: SETTINGS_KEY, queryFn: () => http.get<SettingsView>("/api/admin/settings") });
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => http.put<SettingsView>("/api/admin/settings", body),
    onSuccess: (data) => queryClient.setQueryData(SETTINGS_KEY, data)
  });

  if (settings.isPending) return <Spinner />;
  if (settings.error) return <Alert>{errorMessage(settings.error)}</Alert>;
  const current = settings.data;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const whatsapp = String(form.get("whatsappNumber") ?? "").trim();
    const problem = whatsapp ? phoneProblem(whatsapp) : "";
    setPhoneError(problem || undefined);
    if (problem) return;
    save.mutate({
      whatsappNumber: whatsapp || null,
      contact: {
        instagram: String(form.get("instagram") ?? "").trim(),
        address: String(form.get("address") ?? "").trim(),
        hours: String(form.get("hours") ?? "").trim()
      },
      defaultLeadTimeDays: Number(form.get("defaultLeadTimeDays"))
    });
  }

  return (
    <>
      <PageHeader title="Configuración" description={`Versión ${current.version} · guardada ${formatDateTime(current.updatedAt)}. Cada cambio queda en la auditoría.`} />
      <form onSubmit={onSubmit} className="space-y-6">
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
        {save.isSuccess && <Notice>Configuración guardada (versión {save.data.version}).</Notice>}
        <Card title="Tienda y WhatsApp">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="WhatsApp de la tienda" name="whatsappNumber" defaultValue={current.whatsappNumber ? formatPhone(current.whatsappNumber) : ""} hint="Honduras: 8 dígitos. Vacío = usar el de respaldo del despliegue." error={phoneError} />
            <TextField label="Instagram" name="instagram" defaultValue={current.contact.instagram ?? ""} placeholder="@goat2caps" />
            <TextField label="Dirección o punto de entrega" name="address" defaultValue={current.contact.address ?? ""} />
            <TextField label="Horario" name="hours" defaultValue={current.contact.hours ?? ""} />
          </div>
        </Card>
        <Card title="Pedidos">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Tiempo estimado de adquisición (días)" name="defaultLeadTimeDays" type="number" min={1} max={120} defaultValue={current.defaultLeadTimeDays} hint="Estimación comercial, no garantía. Cada producto podrá tener el suyo." />
            <div className="space-y-1 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Adelanto de encargos</p>
              <p>{current.onDemandDepositBps / 100} % del precio de venta (regla del negocio, no editable).</p>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Pago de productos en stock</p>
              <p className="text-muted">Por definir (pendiente P-02).</p>
            </div>
          </div>
        </Card>
        <Button type="submit" disabled={save.isPending}>Guardar configuración</Button>
      </form>
    </>
  );
}
