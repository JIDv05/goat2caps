import { useState, type FormEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HONDURAS_DEPARTMENTS, type CustomerView, type OrderSummaryView, type Page } from "@goat2caps/shared";
import { Link } from "react-router";
import { Button } from "../../../components/ui/Button.js";
import { Drawer } from "../../../components/ui/Drawer.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { ApiError, errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime, formatPhone } from "../../../lib/format.js";
import { formatCents } from "../../../lib/money.js";
import { OrderStatusBadge } from "../orders/OrderStatusBadge.js";
import { whatsappLink } from "../../../lib/whatsapp.js";

const KEY = ["admin", "customers"];
const LIMIT = 50;

export function CustomersPage() {
  const auth = useAuth();
  const canWrite = auth.can("customers:write");
  const [q, setQ] = useState("");
  const [department, setDepartment] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<CustomerView | "new" | null>(null);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (q) params.set("q", q);
  if (department) params.set("department", department);
  const customers = useQuery({
    queryKey: [...KEY, params.toString()],
    queryFn: () => http.get<Page<CustomerView>>(`/api/admin/customers?${params.toString()}`),
    placeholderData: keepPreviousData
  });
  const pages = customers.data ? Math.max(1, Math.ceil(customers.data.total / LIMIT)) : 1;
  const control = "rounded-md border border-line bg-ink px-3 py-2 text-sm";

  return (
    <>
      <PageHeader
        title="Clientes"
        description="Clientes registrados por el equipo (no necesitan cuenta en la tienda)."
        actions={canWrite && <Button onClick={() => setEditing("new")}>Nuevo cliente</Button>}
      />
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <input aria-label="Buscar cliente" placeholder="Nombre, código o teléfono" className={`${control} min-w-56 flex-1`} value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
          <select aria-label="Filtrar por departamento" className={control} value={department} onChange={(event) => { setPage(1); setDepartment(event.target.value); }}>
            <option value="">Todos los departamentos</option>
            {HONDURAS_DEPARTMENTS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        {customers.isPending && <Spinner />}
        {customers.error && <Alert>{errorMessage(customers.error)}</Alert>}
        <ul className="divide-y divide-line">
          {customers.data?.items.map((customer) => (
            <li key={customer.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <div className="min-w-48 flex-1">
                <p className="font-semibold">{customer.name} {!customer.active && <Badge>Inactivo</Badge>}</p>
                <p className="text-xs text-muted">{customer.code}{customer.department && ` · ${customer.municipality ? `${customer.municipality}, ` : ""}${customer.department}`}</p>
              </div>
              <span className="text-muted">{formatPhone(customer.phone)}</span>
              <a href={whatsappLink(customer.whatsapp ?? customer.phone)} target="_blank" rel="noreferrer" className="font-semibold text-success">WhatsApp</a>
              <Button variant="ghost" onClick={() => setEditing(customer)}>{canWrite ? "Editar" : "Ver"}</Button>
            </li>
          ))}
        </ul>
        {customers.data?.items.length === 0 && <p className="py-6 text-sm text-muted">No hay clientes con ese filtro.</p>}
        <div className="mt-4 flex items-center justify-between text-sm text-muted">
          <span>{customers.data?.total ?? 0} cliente(s)</span>
          <div className="space-x-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
          </div>
        </div>
      </Card>
      {editing && <CustomerDrawer customer={editing === "new" ? null : editing} canWrite={canWrite} onClose={() => setEditing(null)} />}
    </>
  );
}

function CustomerDrawer({ customer, canWrite, onClose }: { customer: CustomerView | null; canWrite: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [duplicate, setDuplicate] = useState<{ name: string; code: string; body: Record<string, unknown> } | null>(null);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => customer
      ? http.patch<CustomerView>(`/api/admin/customers/${customer.id}`, body)
      : http.post<CustomerView>("/api/admin/customers", body),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: KEY }); onClose(); },
    onError: (error, body) => {
      if (error instanceof ApiError && error.code === "DUPLICATE_PHONE") {
        setDuplicate({ name: String(error.details?.name ?? ""), code: String(error.details?.code ?? ""), body });
      }
    }
  });
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDuplicate(null);
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    save.mutate({
      name: text("name"), phone: text("phone"), whatsapp: text("whatsapp"), department: text("department") || null,
      municipality: text("municipality"), address: text("address"), notes: text("notes")
    });
  }
  const showError = save.error && !(save.error instanceof ApiError && save.error.code === "DUPLICATE_PHONE");
  return (
    <Drawer title={customer ? customer.name : "Nuevo cliente"} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {showError && <Alert>{errorMessage(save.error)}</Alert>}
        {duplicate && (
          <div role="alert" className="space-y-3 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
            <p>Ese teléfono ya pertenece a <strong>{duplicate.name}</strong> ({duplicate.code}). ¿Es otra persona?</p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => save.mutate({ ...duplicate.body, confirmDuplicatePhone: true })}>Sí, registrar de todos modos</Button>
              <Button variant="ghost" onClick={() => setDuplicate(null)}>Revisar</Button>
            </div>
          </div>
        )}
        <fieldset disabled={!canWrite} className="space-y-4">
          <TextField label="Nombre" name="name" defaultValue={customer?.name} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Teléfono" name="phone" defaultValue={customer ? formatPhone(customer.phone) : ""} inputMode="tel" required hint="Honduras: 8 dígitos" />
            <TextField label="WhatsApp (si es otro)" name="whatsapp" defaultValue={customer?.whatsapp ? formatPhone(customer.whatsapp) : ""} inputMode="tel" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Departamento" name="department" defaultValue={customer?.department ?? ""}>
              <option value="">Sin dato</option>
              {HONDURAS_DEPARTMENTS.map((name) => <option key={name} value={name}>{name}</option>)}
            </SelectField>
            <TextField label="Municipio" name="municipality" defaultValue={customer?.municipality} />
          </div>
          <TextField label="Dirección" name="address" defaultValue={customer?.address} />
          <div className="space-y-1">
            <label htmlFor="customer-notes" className="block text-xs font-semibold uppercase tracking-wider text-muted">Observaciones</label>
            <textarea id="customer-notes" name="notes" rows={3} defaultValue={customer?.notes} className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm" />
          </div>
        </fieldset>
        {canWrite && (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={save.isPending}>{customer ? "Guardar" : "Crear cliente"}</Button>
            {customer && (
              <Button variant="danger" disabled={save.isPending} onClick={() => save.mutate({ active: !customer.active })}>
                {customer.active ? "Desactivar" : "Activar"}
              </Button>
            )}
          </div>
        )}
      </form>
      {customer && <CustomerOrders customerId={customer.id} />}
    </Drawer>
  );
}

function CustomerOrders({ customerId }: { customerId: string }) {
  const auth = useAuth();
  const orders = useQuery({
    queryKey: ["admin", "orders", "customer", customerId],
    queryFn: () => http.get<Page<OrderSummaryView>>(`/api/admin/orders?customerId=${customerId}&limit=50`),
    enabled: auth.can("orders:read")
  });
  if (!auth.can("orders:read")) return null;
  return (
    <section className="mt-8 border-t border-line pt-6">
      <h3 className="mb-3 font-display text-xl uppercase">Historial de pedidos</h3>
      {orders.isPending && <Spinner />}
      <ul className="divide-y divide-line text-sm">
        {orders.data?.items.map((order) => (
          <li key={order.id} className="flex flex-wrap items-center gap-2 py-2">
            <Link to={`/admin/pedidos/${order.id}`} className="font-semibold hover:text-accent">{order.code}</Link>
            <OrderStatusBadge status={order.status} />
            <span className="ml-auto text-muted">{formatDateTime(order.createdAt)} · {formatCents(order.totalCents)}</span>
          </li>
        ))}
      </ul>
      {orders.data?.items.length === 0 && <p className="text-sm text-muted">Todavía no tiene pedidos.</p>}
    </section>
  );
}
