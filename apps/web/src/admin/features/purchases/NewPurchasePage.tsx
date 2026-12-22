import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { parseLempirasInput, type FileView, type Page, type PendingProcurementView, type ProductView, type PurchaseView, type SupplierView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Card, PageHeader } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { ProofUpload } from "../../../components/ui/ProofUpload.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useIdempotencyKey } from "../../../lib/idempotency.js";
import { centsToInput, formatCents } from "../../../lib/money.js";

interface Line {
  key: string;
  productId: string;
  name: string;
  quantity: number;
  unitCost: string;
  orderId?: string;
  orderItemId?: string;
  orderCode?: string;
}

export function NewPurchasePage() {
  const navigate = useNavigate();
  const key = useIdempotencyKey();
  const suppliers = useQuery({ queryKey: ["admin", "suppliers", "active"], queryFn: () => http.get<Page<SupplierView>>("/api/admin/suppliers?active=true&limit=100") });
  const pending = useQuery({ queryKey: ["admin", "purchases", "pending"], queryFn: () => http.get<PendingProcurementView[]>("/api/admin/purchases/pending-order-items") });
  const [supplierId, setSupplierId] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [productQuery, setProductQuery] = useState("");
  const [leadTime, setLeadTime] = useState("");
  const [notes, setNotes] = useState("");
  const [proofs, setProofs] = useState<FileView[]>([]);
  const products = useQuery({
    queryKey: ["admin", "products", "pick", productQuery],
    queryFn: () => http.get<Page<ProductView>>(`/api/admin/products?limit=8&q=${encodeURIComponent(productQuery)}`),
    enabled: productQuery.trim().length >= 2
  });

  const total = lines.reduce((sum, line) => {
    const parsed = parseLempirasInput(line.unitCost);
    return parsed.ok ? sum + parsed.cents * BigInt(line.quantity) : sum;
  }, 0n);

  const create = useMutation({
    mutationFn: () => http.post<PurchaseView>("/api/admin/purchases", {
      supplierId,
      lines: lines.map(({ productId, quantity, unitCost, orderId, orderItemId }) => ({ productId, quantity, unitCost, ...(orderId ? { orderId, orderItemId } : {}) })),
      ...(leadTime ? { leadTimeDays: Number(leadTime) } : {}),
      proofFileIds: proofs.map((proof) => proof.id),
      notes
    }, { idempotencyKey: key.current() }),
    onSuccess: (purchase) => { key.renew(); navigate(`/admin/adquisiciones/${purchase.id}`, { replace: true }); }
  });

  const toggleOrderItem = (item: PendingProcurementView) => {
    if (lines.some((line) => line.orderItemId === item.itemId)) setLines(lines.filter((line) => line.orderItemId !== item.itemId));
    else setLines([...lines, {
      key: item.itemId, productId: item.productId, name: item.productName, quantity: item.quantity,
      unitCost: centsToInput(item.referenceCostCents), orderId: item.orderId, orderItemId: item.itemId, orderCode: item.orderCode
    }]);
  };
  const update = (lineKey: string, change: Partial<Line>) => setLines(lines.map((line) => (line.key === lineKey ? { ...line, ...change } : line)));

  return (
    <>
      <PageHeader title="Nueva adquisición" description="Lo que se le pide a un proveedor. Elige encargos de clientes (con adelanto verificado) o agrega reposición de stock." actions={<Link to="/admin/adquisiciones" className="text-sm font-semibold uppercase text-muted hover:text-paper">← Adquisiciones</Link>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Card title="Proveedor">
            <SelectField label="Proveedor" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
              <option value="">Elige un proveedor</option>
              {suppliers.data?.items.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.tradeName}{supplier.defaultLeadTimeDays ? ` (~${supplier.defaultLeadTimeDays} días)` : ""}</option>)}
            </SelectField>
          </Card>
          <Card title="Encargos de clientes">
            {pending.data?.length === 0 && <p className="text-sm text-muted">No hay encargos con adelanto verificado esperando ser pedidos.</p>}
            <ul className="space-y-2 text-sm">
              {pending.data?.map((item) => (
                <li key={item.itemId}>
                  <label className="flex cursor-pointer flex-wrap items-center gap-3 rounded-md border border-line p-3 hover:border-muted">
                    <input type="checkbox" className="accent-accent" checked={lines.some((line) => line.orderItemId === item.itemId)} onChange={() => toggleOrderItem(item)} />
                    <span className="flex-1">{item.quantity} × {item.productName} <span className="text-muted">· {item.productCode}</span></span>
                    <span className="text-muted">{item.orderCode} · {item.customerName}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Reposición de stock">
            <TextField label="Agregar producto" value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder="Nombre o código" />
            <ul className="mt-2 divide-y divide-line text-sm">
              {productQuery.trim().length >= 2 && products.data?.items.map((product) => (
                <li key={product.id}>
                  <button type="button" className="w-full py-2 text-left hover:text-accent" onClick={() => {
                    setLines([...lines, { key: crypto.randomUUID(), productId: product.id, name: product.name, quantity: 1, unitCost: centsToInput(product.onDemand.referenceCostCents) }]);
                    setProductQuery("");
                  }}>{product.name} <span className="text-muted">· {product.code}</span></button>
                </li>
              ))}
            </ul>
          </Card>
          {lines.length > 0 && (
            <Card title="Líneas">
              <ul className="space-y-3 text-sm">
                {lines.map((line) => (
                  <li key={line.key} className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-[1fr_6rem_9rem_auto] sm:items-center">
                    <div>
                      <p className="font-semibold">{line.name}</p>
                      <p className="text-xs text-muted">{line.orderCode ? `Encargo del pedido ${line.orderCode}` : "Reposición de stock"}</p>
                    </div>
                    <input aria-label={`Cantidad de ${line.name}`} type="number" min={1} value={line.quantity} disabled={Boolean(line.orderItemId)} onChange={(event) => update(line.key, { quantity: Math.max(1, Number(event.target.value) || 1) })} className="rounded border border-line bg-ink px-2 py-1 disabled:opacity-60" />
                    <input aria-label={`Costo unitario de ${line.name}`} placeholder="Costo c/u (L)" value={line.unitCost} onChange={(event) => update(line.key, { unitCost: event.target.value })} className="rounded border border-line bg-ink px-2 py-1" inputMode="decimal" />
                    <button type="button" className="text-xs text-accent" onClick={() => setLines(lines.filter((item) => item.key !== line.key))}>Quitar</button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card title="Resumen">
          <div className="space-y-4">
            <TextField label="Días estimados de llegada" type="number" min={1} max={120} value={leadTime} onChange={(event) => setLeadTime(event.target.value)} hint="Vacío = el del proveedor o 7 días. Es una estimación, no una garantía." />
            <TextField label="Notas" value={notes} onChange={(event) => setNotes(event.target.value)} />
            <ProofUpload endpoint="/api/admin/purchases/proofs" files={proofs} onChange={setProofs} label="+ Comprobante del proveedor" />
            <div className="flex justify-between border-t border-line pt-3 font-semibold"><span>Costo total</span><span className="font-display text-xl">{formatCents(total.toString())}</span></div>
            {create.error && <Alert>{errorMessage(create.error)}</Alert>}
            <Button className="w-full" disabled={!supplierId || lines.length === 0 || create.isPending} onClick={() => create.mutate()}>Solicitar al proveedor</Button>
          </div>
        </Card>
      </div>
    </>
  );
}
