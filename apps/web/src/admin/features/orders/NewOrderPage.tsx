import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { orderTotals, parseLempirasInput, type CustomerView, type FulfillmentType, type OrderView, type Page, type ProductView } from "@goat2caps/shared";
import { AvailabilityBadge } from "../../../components/catalog/AvailabilityBadge.js";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Card, PageHeader } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { formatPhone } from "../../../lib/format.js";
import { useIdempotencyKey } from "../../../lib/idempotency.js";
import { formatCents } from "../../../lib/money.js";

interface Line {
  product: ProductView;
  fulfillment: FulfillmentType;
  quantity: number;
}

/**
 * Registrar un pedido acordado por WhatsApp. Los importes que se muestran son una vista previa
 * calculada con la misma función que usa la API; el servidor recalcula y decide.
 */
export function NewOrderPage() {
  const navigate = useNavigate();
  const key = useIdempotencyKey();
  const [customerQuery, setCustomerQuery] = useState("");
  const [customer, setCustomer] = useState<CustomerView | null>(null);
  const [productQuery, setProductQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [shipping, setShipping] = useState("");
  const [notes, setNotes] = useState("");

  const customers = useQuery({
    queryKey: ["admin", "customers", "pick", customerQuery],
    queryFn: () => http.get<Page<CustomerView>>(`/api/admin/customers?active=true&limit=8&q=${encodeURIComponent(customerQuery)}`),
    enabled: customer === null && customerQuery.trim().length >= 2
  });
  const products = useQuery({
    queryKey: ["admin", "products", "pick", productQuery],
    queryFn: () => http.get<Page<ProductView>>(`/api/admin/products?limit=8&q=${encodeURIComponent(productQuery)}`),
    enabled: productQuery.trim().length >= 2
  });

  const shippingCents = useMemo(() => {
    if (!shipping.trim()) return 0n;
    const parsed = parseLempirasInput(shipping);
    return parsed.ok ? parsed.cents : null;
  }, [shipping]);
  const totals = orderTotals(lines.map((line) => ({ unitPriceCents: BigInt(line.product.priceCents), quantity: line.quantity })), shippingCents ?? 0n);

  const create = useMutation({
    mutationFn: () => http.post<OrderView>("/api/admin/orders", {
      customerId: customer?.id,
      items: lines.map((line) => ({ productId: line.product.id, quantity: line.quantity, fulfillment: line.fulfillment })),
      shipping,
      notes
    }, { idempotencyKey: key.current() }),
    onSuccess: (order) => { key.renew(); navigate(`/admin/pedidos/${order.id}`, { replace: true }); }
  });

  function addLine(product: ProductView) {
    const fulfillment: FulfillmentType = product.stock.available > 0 ? "STOCK" : "ON_DEMAND";
    if (lines.some((line) => line.product.id === product.id && line.fulfillment === fulfillment)) return;
    setLines([...lines, { product, fulfillment, quantity: 1 }]);
    setProductQuery("");
  }
  const updateLine = (index: number, change: Partial<Line>) => setLines(lines.map((line, i) => (i === index ? { ...line, ...change } : line)));

  return (
    <>
      <PageHeader title="Nuevo pedido" description="Registra lo que se acordó con el cliente. Las gorras en stock se apartan al guardar." actions={<Link to="/admin/pedidos" className="text-sm font-semibold uppercase text-muted hover:text-paper">← Pedidos</Link>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Card title="Cliente">
            {customer ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="font-semibold">{customer.name}</p><p className="text-xs text-muted">{customer.code} · {formatPhone(customer.phone)}</p></div>
                <Button variant="ghost" onClick={() => setCustomer(null)}>Cambiar</Button>
              </div>
            ) : (
              <div className="space-y-2">
                <TextField label="Buscar cliente" value={customerQuery} onChange={(event) => setCustomerQuery(event.target.value)} placeholder="Nombre o teléfono" hint="¿No existe? Regístralo en Clientes." />
                <ul className="divide-y divide-line">
                  {customers.data?.items.map((item) => (
                    <li key={item.id}><button type="button" className="w-full py-2 text-left text-sm hover:text-accent" onClick={() => setCustomer(item)}>{item.name} <span className="text-muted">· {formatPhone(item.phone)}</span></button></li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
          <Card title="Productos">
            <TextField label="Agregar producto" value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder="Nombre, código o color" />
            <ul className="mt-2 divide-y divide-line">
              {productQuery.trim().length >= 2 && products.data?.items.map((product) => (
                <li key={product.id}>
                  <button type="button" disabled={product.availability === "UNAVAILABLE"} onClick={() => addLine(product)} className="flex w-full flex-wrap items-center gap-2 py-2 text-left text-sm hover:text-accent disabled:opacity-40">
                    <span className="flex-1">{product.name} <span className="text-muted">· {product.code}</span></span>
                    <AvailabilityBadge availability={product.availability} leadTimeDays={product.onDemand.effectiveLeadTimeDays} />
                    <span>{formatCents(product.priceCents)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <ul className="mt-4 space-y-3">
              {lines.map((line, index) => (
                <li key={`${line.product.id}-${line.fulfillment}`} className="grid gap-3 rounded-md border border-line p-3 text-sm sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
                  <div>
                    <p className="font-semibold">{line.product.name}</p>
                    <p className="text-xs text-muted">{formatCents(line.product.priceCents)} c/u · {line.product.stock.available} en stock</p>
                  </div>
                  <select aria-label={`Modalidad de ${line.product.name}`} value={line.fulfillment} onChange={(event) => updateLine(index, { fulfillment: event.target.value as FulfillmentType })} className="rounded border border-line bg-ink px-2 py-1">
                    <option value="STOCK" disabled={line.product.stock.available === 0}>Desde stock</option>
                    <option value="ON_DEMAND" disabled={!line.product.onDemand.enabled}>Por encargo (~{line.product.onDemand.effectiveLeadTimeDays} días)</option>
                  </select>
                  <input aria-label={`Cantidad de ${line.product.name}`} type="number" min={1} max={100} value={line.quantity} onChange={(event) => updateLine(index, { quantity: Math.max(1, Number(event.target.value) || 1) })} className="w-20 rounded border border-line bg-ink px-2 py-1" />
                  <button type="button" className="text-xs text-accent" onClick={() => setLines(lines.filter((_, i) => i !== index))}>Quitar</button>
                </li>
              ))}
            </ul>
            {lines.length === 0 && <p className="mt-4 text-sm text-muted">Busca y agrega las gorras del pedido.</p>}
          </Card>
          <Card title="Envío y notas">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Envío nacional (L)" value={shipping} onChange={(event) => setShipping(event.target.value)} hint="Opcional; se suma al saldo. Puedes fijarlo después." error={shippingCents === null ? "Monto inválido" : undefined} inputMode="decimal" />
              <TextField label="Notas" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </div>
          </Card>
        </div>
        <Card title="Resumen">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Gorras</dt><dd>{formatCents(totals.subtotalCents.toString())}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Envío</dt><dd>{formatCents(totals.shippingCents.toString())}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{formatCents(totals.totalCents.toString())}</dd></div>
            <div className="flex justify-between text-accent"><dt>Adelanto (50 % de las gorras)</dt><dd className="font-display text-xl">{formatCents(totals.depositRequiredCents.toString())}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Saldo antes de entregar</dt><dd>{formatCents((totals.totalCents - totals.depositRequiredCents).toString())}</dd></div>
          </dl>
          {create.error && <div className="mt-4"><Alert>{errorMessage(create.error)}</Alert></div>}
          <Button className="mt-5 w-full" disabled={!customer || lines.length === 0 || shippingCents === null || create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? "Guardando…" : "Registrar pedido"}
          </Button>
        </Card>
      </div>
    </>
  );
}
