import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { INVENTORY_MOVEMENT_LABELS, type InventoryMovementView, type InventoryRowView, type Page } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, Notice, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDateTime } from "../../../lib/format.js";
import { useIdempotencyKey } from "../../../lib/idempotency.js";
import { formatCents } from "../../../lib/money.js";

export function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selected = searchParams.get("producto");
  const [q, setQ] = useState("");
  const [stock, setStock] = useState("any");
  const params = new URLSearchParams({ limit: "100", stock });
  if (q) params.set("q", q);
  const rows = useQuery({
    queryKey: ["admin", "inventory", params.toString()],
    queryFn: () => http.get<Page<InventoryRowView>>(`/api/admin/inventory?${params.toString()}`),
    placeholderData: keepPreviousData
  });
  const select = "rounded-md border border-line bg-ink px-3 py-2 text-sm";

  return (
    <>
      <PageHeader title="Inventario" description="Unidades físicas por producto. Solo cambian con entradas, ajustes con motivo, reservas y entregas; todo queda en el historial." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <Card>
          <div className="mb-4 flex flex-wrap gap-3">
            <input aria-label="Buscar producto" placeholder="Buscar por nombre o código" className={`${select} flex-1`} value={q} onChange={(event) => setQ(event.target.value)} />
            <select aria-label="Existencias" className={select} value={stock} onChange={(event) => setStock(event.target.value)}>
              <option value="any">Todos</option>
              <option value="available">Con unidades disponibles</option>
              <option value="reserved">Con unidades reservadas</option>
              <option value="empty">Sin unidades</option>
            </select>
          </div>
          {rows.isPending && <Spinner />}
          {rows.error && <Alert>{errorMessage(rows.error)}</Alert>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted">
                <tr><th className="py-2">Producto</th><th className="text-right">Disponibles</th><th className="text-right">Reservadas</th><th className="text-right">Total físico</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.data?.items.map((row) => (
                  <tr
                    key={row.productId}
                    className={`cursor-pointer hover:bg-surface-2 ${selected === row.productId ? "bg-surface-2" : ""}`}
                    onClick={() => setSearchParams({ producto: row.productId })}
                  >
                    <td className="py-3">
                      <span className="font-semibold">{row.name}</span>
                      <span className="block text-xs text-muted">{row.brandName} · {row.code}{!row.active && " · archivado"}</span>
                    </td>
                    <td className="text-right font-display text-lg">{row.available}</td>
                    <td className="text-right">{row.reserved}</td>
                    <td className="text-right text-muted">{row.onHand}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.data?.items.length === 0 && <p className="py-6 text-sm text-muted">No hay productos con ese filtro.</p>}
        </Card>
        {selected ? <ProductStockPanel key={selected} productId={selected} row={rows.data?.items.find((row) => row.productId === selected)} /> : (
          <Card><p className="text-sm text-muted">Elige un producto para registrar entradas o ajustes y ver su historial.</p></Card>
        )}
      </div>
    </>
  );
}

function ProductStockPanel({ productId, row }: { productId: string; row: InventoryRowView | undefined }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const movements = useQuery({
    queryKey: ["admin", "inventory", productId, "movements"],
    queryFn: () => http.get<Page<InventoryMovementView>>(`/api/admin/inventory/${productId}/movements?limit=50`)
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "inventory"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
  };

  return (
    <div className="space-y-6">
      <Card title={row?.name ?? "Producto"}>
        {row && (
          <dl className="grid grid-cols-3 gap-3 text-center">
            <div><dt className="text-xs uppercase text-muted">Disponibles</dt><dd className="font-display text-3xl">{row.available}</dd></div>
            <div><dt className="text-xs uppercase text-muted">Reservadas</dt><dd className="font-display text-3xl">{row.reserved}</dd></div>
            <div><dt className="text-xs uppercase text-muted">Físicas</dt><dd className="font-display text-3xl text-muted">{row.onHand}</dd></div>
          </dl>
        )}
      </Card>
      {auth.can("inventory:adjust") && <StockForms productId={productId} onDone={refresh} />}
      <Card title="Historial">
        {movements.isPending && <Spinner />}
        {movements.error && <Alert>{errorMessage(movements.error)}</Alert>}
        <ul className="divide-y divide-line text-sm">
          {movements.data?.items.map((movement) => (
            <li key={movement.id} className="py-3">
              <div className="flex items-center justify-between gap-2">
                <Badge tone={movement.availableAfter >= movement.availableBefore ? "success" : "accent"}>{INVENTORY_MOVEMENT_LABELS[movement.type]}</Badge>
                <span className="font-semibold">{movement.quantity} u.</span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Disponibles {movement.availableBefore} → {movement.availableAfter} · {formatDateTime(movement.createdAt)} · {movement.recordedBy?.name ?? "Sistema"}
                {movement.unitCostCents && ` · costo ${formatCents(movement.unitCostCents)} c/u`}
              </p>
              {movement.reason && <p className="mt-1 text-xs">{movement.reason}</p>}
            </li>
          ))}
        </ul>
        {movements.data?.items.length === 0 && <p className="py-4 text-sm text-muted">Sin movimientos todavía.</p>}
      </Card>
    </div>
  );
}

function StockForms({ productId, onDone }: { productId: string; onDone: () => void }) {
  const [mode, setMode] = useState<"entry" | "adjustment">("entry");
  const [done, setDone] = useState<string | null>(null);
  const key = useIdempotencyKey();
  const submit = useMutation({
    mutationFn: (body: Record<string, unknown>) => http.post<InventoryMovementView>(
      `/api/admin/inventory/${productId}/${mode === "entry" ? "entries" : "adjustments"}`, body, { idempotencyKey: key.current() }
    ),
    onSuccess: (movement) => {
      key.renew();
      setDone(`Listo: ahora hay ${movement.availableAfter} disponible(s).`);
      onDone();
    }
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDone(null);
    const form = new FormData(event.currentTarget);
    const quantity = Number(form.get("quantity"));
    submit.mutate(mode === "entry"
      ? { quantity, unitCost: String(form.get("unitCost") ?? ""), note: String(form.get("note") ?? "") }
      : { direction: String(form.get("direction")), quantity, reason: String(form.get("reason") ?? "") },
    { onSuccess: () => (event.target as HTMLFormElement).reset() });
  }

  return (
    <Card
      title="Registrar"
      actions={
        <div className="flex gap-1 rounded-md bg-ink p-1 text-xs font-semibold uppercase">
          {(["entry", "adjustment"] as const).map((value) => (
            <button key={value} type="button" onClick={() => { setMode(value); key.renew(); setDone(null); }} className={`rounded px-3 py-1 ${mode === value ? "bg-accent" : "text-muted"}`}>
              {value === "entry" ? "Entrada" : "Ajuste"}
            </button>
          ))}
        </div>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {submit.error && <Alert>{errorMessage(submit.error)}</Alert>}
        {done && <Notice>{done}</Notice>}
        {mode === "adjustment" && (
          <SelectField label="Tipo de ajuste" name="direction" defaultValue="OUT">
            <option value="OUT">Restar (daño, pérdida, conteo menor)</option>
            <option value="IN">Sumar (conteo mayor)</option>
          </SelectField>
        )}
        <TextField label="Cantidad" name="quantity" type="number" min={1} max={10000} required />
        {mode === "entry" ? (
          <>
            <TextField label="Costo por unidad (L)" name="unitCost" hint="Opcional" inputMode="decimal" />
            <TextField label="Nota" name="note" hint="Opcional, p. ej. de dónde vienen" />
          </>
        ) : (
          <TextField label="Motivo" name="reason" required hint="Obligatorio; queda en la auditoría" />
        )}
        <Button type="submit" disabled={submit.isPending}>{mode === "entry" ? "Registrar entrada" : "Registrar ajuste"}</Button>
      </form>
    </Card>
  );
}
