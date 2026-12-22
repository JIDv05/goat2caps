import { useState, type FormEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Page, SupplierView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Drawer } from "../../../components/ui/Drawer.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatPhone } from "../../../lib/format.js";
import { whatsappLink } from "../../../lib/whatsapp.js";

const KEY = ["admin", "suppliers"];

export function SuppliersPage() {
  const auth = useAuth();
  const canWrite = auth.can("suppliers:write");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<SupplierView | "new" | null>(null);
  const params = new URLSearchParams({ limit: "100" });
  if (q) params.set("q", q);
  const suppliers = useQuery({
    queryKey: [...KEY, params.toString()],
    queryFn: () => http.get<Page<SupplierView>>(`/api/admin/suppliers?${params.toString()}`),
    placeholderData: keepPreviousData
  });

  return (
    <>
      <PageHeader
        title="Proveedores"
        description="A quién se le compran las gorras que se piden por encargo o para reponer stock."
        actions={canWrite && <Button onClick={() => setEditing("new")}>Nuevo proveedor</Button>}
      />
      <Card>
        <input aria-label="Buscar proveedor" placeholder="Buscar por nombre, contacto, código o teléfono" className="mb-4 w-full rounded-md border border-line bg-ink px-3 py-2 text-sm" value={q} onChange={(event) => setQ(event.target.value)} />
        {suppliers.isPending && <Spinner />}
        {suppliers.error && <Alert>{errorMessage(suppliers.error)}</Alert>}
        <ul className="divide-y divide-line">
          {suppliers.data?.items.map((supplier) => (
            <li key={supplier.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <div className="min-w-48 flex-1">
                <p className="font-semibold">{supplier.tradeName} {!supplier.active && <Badge>Inactivo</Badge>}</p>
                <p className="text-xs text-muted">{supplier.code}{supplier.contactName && ` · ${supplier.contactName}`}{supplier.defaultLeadTimeDays && ` · entrega habitual ~${supplier.defaultLeadTimeDays} días`}</p>
              </div>
              <span className="text-muted">{formatPhone(supplier.phone)}</span>
              {supplier.whatsapp && <a href={whatsappLink(supplier.whatsapp)} target="_blank" rel="noreferrer" className="font-semibold text-success">WhatsApp</a>}
              <Button variant="ghost" onClick={() => setEditing(supplier)}>{canWrite ? "Editar" : "Ver"}</Button>
            </li>
          ))}
        </ul>
        {suppliers.data?.items.length === 0 && <p className="py-6 text-sm text-muted">No hay proveedores.</p>}
      </Card>
      {editing && <SupplierDrawer supplier={editing === "new" ? null : editing} canWrite={canWrite} onClose={() => setEditing(null)} />}
    </>
  );
}

function SupplierDrawer({ supplier, canWrite, onClose }: { supplier: SupplierView | null; canWrite: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => supplier
      ? http.patch<SupplierView>(`/api/admin/suppliers/${supplier.id}`, body)
      : http.post<SupplierView>("/api/admin/suppliers", body),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: KEY }); onClose(); }
  });
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    save.mutate({
      tradeName: text("tradeName"), contactName: text("contactName"), phone: text("phone"), whatsapp: text("whatsapp"),
      address: text("address"), notes: text("notes"), defaultLeadTimeDays: text("defaultLeadTimeDays") ? Number(text("defaultLeadTimeDays")) : null
    });
  }
  return (
    <Drawer title={supplier ? supplier.tradeName : "Nuevo proveedor"} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
        <fieldset disabled={!canWrite} className="space-y-4">
          <TextField label="Nombre comercial" name="tradeName" defaultValue={supplier?.tradeName} required />
          <TextField label="Persona de contacto" name="contactName" defaultValue={supplier?.contactName} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Teléfono" name="phone" defaultValue={supplier?.phone ? formatPhone(supplier.phone) : ""} inputMode="tel" />
            <TextField label="WhatsApp" name="whatsapp" defaultValue={supplier?.whatsapp ? formatPhone(supplier.whatsapp) : ""} inputMode="tel" />
          </div>
          <TextField label="Dirección" name="address" defaultValue={supplier?.address} />
          <TextField label="Entrega habitual (días)" name="defaultLeadTimeDays" type="number" min={1} max={120} defaultValue={supplier?.defaultLeadTimeDays ?? ""} hint="Informativo; cada adquisición tendrá su fecha estimada." />
          <div className="space-y-1">
            <label htmlFor="supplier-notes" className="block text-xs font-semibold uppercase tracking-wider text-muted">Observaciones</label>
            <textarea id="supplier-notes" name="notes" rows={3} defaultValue={supplier?.notes} className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm" />
          </div>
        </fieldset>
        {canWrite && (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={save.isPending}>{supplier ? "Guardar" : "Crear proveedor"}</Button>
            {supplier && (
              <Button variant="danger" disabled={save.isPending} onClick={() => save.mutate({ active: !supplier.active })}>
                {supplier.active ? "Desactivar" : "Activar"}
              </Button>
            )}
          </div>
        )}
      </form>
    </Drawer>
  );
}
