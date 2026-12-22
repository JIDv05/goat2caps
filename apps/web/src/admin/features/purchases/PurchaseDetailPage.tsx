import { useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type FileView, type PaymentMethod, type PurchaseView, type SupplierPaymentView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Card, Notice, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { ProofUpload } from "../../../components/ui/ProofUpload.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDate, hondurasToday } from "../../../lib/dates.js";
import { formatDateTime } from "../../../lib/format.js";
import { useIdempotencyKey } from "../../../lib/idempotency.js";
import { centsToInput, formatCents } from "../../../lib/money.js";
import { whatsappLink } from "../../../lib/whatsapp.js";
import { PurchaseStatusBadge } from "./PurchasesPage.js";

export function PurchaseDetailPage() {
  const { id } = useParams();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const purchase = useQuery({ queryKey: ["admin", "purchases", "detail", id], queryFn: () => http.get<PurchaseView>(`/api/admin/purchases/${id}`) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "purchases"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "inventory"] });
  };
  if (purchase.isPending) return <Spinner />;
  if (purchase.error) return <Alert>{errorMessage(purchase.error)}</Alert>;
  const data = purchase.data;
  const open = data.status === "REQUESTED" || data.status === "PARTIALLY_RECEIVED";

  return (
    <>
      <PageHeader title={data.code} description={`${data.supplier.name} · solicitada ${formatDateTime(data.requestedAt)}`} actions={<Link to="/admin/adquisiciones" className="text-sm font-semibold uppercase text-muted hover:text-paper">← Adquisiciones</Link>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <PurchaseStatusBadge status={data.status} />
              <span>Llegada estimada: <strong>{formatDateTime(data.estimatedArrivalAt).split(",")[0]}</strong></span>
              {data.receivedAt && <span className="text-success">Recibida {formatDateTime(data.receivedAt)}</span>}
              {data.supplier.whatsapp && <a href={whatsappLink(data.supplier.whatsapp)} target="_blank" rel="noreferrer" className="ml-auto font-semibold text-success">WhatsApp del proveedor</a>}
            </div>
            {data.cancellation && <p className="mt-3 text-sm text-accent">Cancelada: {data.cancellation.reason}</p>}
          </Card>
          {open && auth.can("purchases:receive") ? <ReceiveForm purchase={data} onDone={refresh} /> : (
            <Card title="Líneas"><LineList purchase={data} /></Card>
          )}
          {data.receipts.length > 0 && (
            <Card title="Recepciones">
              <ul className="space-y-2 text-sm text-muted">
                {data.receipts.map((receipt, index) => (
                  <li key={index}>{formatDateTime(receipt.at)} · {receipt.by ?? "Sistema"} · {receipt.lines.map((line) => `${line.quantity} × ${data.lines.find((item) => item.id === line.lineId)?.name ?? ""}`).join(", ")}{receipt.notes && ` · ${receipt.notes}`}</li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Costo">
            <p className="font-display text-3xl">{formatCents(data.totalCostCents)}</p>
          </Card>
          <SupplierPaymentsCard purchase={data} canWrite={auth.can("purchases:write")} onDone={() => { refresh(); void queryClient.invalidateQueries({ queryKey: ["admin", "finance"] }); }} />
          {open && auth.can("purchases:write") && <EtaForm purchase={data} onDone={refresh} />}
          <ProofsCard purchase={data} canWrite={auth.can("purchases:write")} onDone={refresh} />
          {data.etaHistory.length > 0 && (
            <Card title="Cambios de fecha">
              <ul className="space-y-2 text-xs text-muted">
                {data.etaHistory.map((entry, index) => <li key={index}>{formatDateTime(entry.at)}: {formatDateTime(entry.from).split(",")[0]} → {formatDateTime(entry.to).split(",")[0]} · {entry.reason}</li>)}
              </ul>
            </Card>
          )}
          {open && auth.can("purchases:write") && data.receipts.length === 0 && <CancelPurchase purchase={data} onDone={refresh} />}
        </div>
      </div>
    </>
  );
}

function LineList({ purchase }: { purchase: PurchaseView }) {
  return (
    <ul className="divide-y divide-line text-sm">
      {purchase.lines.map((line) => (
        <li key={line.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-48 flex-1">
            <p className="font-semibold">{line.name}</p>
            <p className="text-xs text-muted">{line.quantity} × {formatCents(line.unitCostCents)} · recibidas {line.receivedQuantity}/{line.quantity}</p>
          </div>
          {line.order ? <Link to={`/admin/pedidos/${line.order.id}`} className="text-accent">{line.order.code} · {line.order.customerName}</Link> : <span className="text-xs text-muted">Reposición de stock</span>}
        </li>
      ))}
    </ul>
  );
}

function ReceiveForm({ purchase, onDone }: { purchase: PurchaseView; onDone: () => void }) {
  const key = useIdempotencyKey();
  const pendingLines = purchase.lines.filter((line) => line.receivedQuantity < line.quantity);
  const [quantities, setQuantities] = useState<Record<string, number>>(() => Object.fromEntries(pendingLines.map((line) => [line.id, line.quantity - line.receivedQuantity])));
  const [notes, setNotes] = useState("");
  const receive = useMutation({
    mutationFn: () => http.post<PurchaseView>(`/api/admin/purchases/${purchase.id}/receive`, {
      lines: Object.entries(quantities).filter(([, quantity]) => quantity > 0).map(([lineId, quantity]) => ({ lineId, quantity })),
      notes
    }, { idempotencyKey: key.current() }),
    onSuccess: () => { key.renew(); onDone(); }
  });
  return (
    <Card title="Confirmar recepción">
      <p className="mb-4 text-sm text-muted">Revisa físicamente lo que llegó. Los encargos quedan apartados para su cliente; la reposición queda disponible en stock.</p>
      <LineList purchase={purchase} />
      <div className="mt-4 space-y-3">
        {pendingLines.map((line) => (
          <label key={line.id} className="flex items-center justify-between gap-3 text-sm">
            <span>{line.name}{line.order && <span className="text-muted"> · {line.order.code}</span>}</span>
            <input aria-label={`Unidades recibidas de ${line.name}`} type="number" min={0} max={line.quantity - line.receivedQuantity} value={quantities[line.id] ?? 0} onChange={(event) => setQuantities({ ...quantities, [line.id]: Math.max(0, Math.min(line.quantity - line.receivedQuantity, Number(event.target.value) || 0)) })} className="w-20 rounded border border-line bg-ink px-2 py-1" />
          </label>
        ))}
        <TextField label="Notas de la recepción" value={notes} onChange={(event) => setNotes(event.target.value)} />
        {receive.error && <Alert>{errorMessage(receive.error)}</Alert>}
        <Button disabled={receive.isPending || Object.values(quantities).every((quantity) => quantity === 0)} onClick={() => receive.mutate()}>Confirmar lo recibido</Button>
      </div>
    </Card>
  );
}

function EtaForm({ purchase, onDone }: { purchase: PurchaseView; onDone: () => void }) {
  const [date, setDate] = useState(purchase.estimatedArrivalAt.slice(0, 10));
  const [reason, setReason] = useState("");
  const save = useMutation({ mutationFn: () => http.patch(`/api/admin/purchases/${purchase.id}/eta`, { estimatedArrivalAt: date, reason }), onSuccess: () => { setReason(""); onDone(); } });
  return (
    <Card title="Mover fecha estimada">
      <div className="space-y-3">
        <TextField label="Nueva fecha" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        <TextField label="Motivo" value={reason} onChange={(event) => setReason(event.target.value)} />
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
        {save.isSuccess && <Notice>Fecha actualizada; los pedidos ligados también.</Notice>}
        <Button variant="secondary" disabled={reason.trim().length < 5 || save.isPending} onClick={() => save.mutate()}>Guardar fecha</Button>
      </div>
    </Card>
  );
}

function ProofsCard({ purchase, canWrite, onDone }: { purchase: PurchaseView; canWrite: boolean; onDone: () => void }) {
  const [files, setFiles] = useState<FileView[]>([]);
  const attach = useMutation({ mutationFn: (ids: string[]) => http.post(`/api/admin/purchases/${purchase.id}/proofs`, { proofFileIds: ids }), onSuccess: () => { setFiles([]); onDone(); } });
  return (
    <Card title="Comprobantes">
      <div className="space-y-3 text-sm">
        {purchase.proofs.map((proof, index) => <a key={proof.fileId} href={proof.url} target="_blank" rel="noreferrer" className="block text-accent">Comprobante {index + 1}</a>)}
        {purchase.proofs.length === 0 && <p className="text-muted">Sin comprobantes.</p>}
        {canWrite && <ProofUpload endpoint="/api/admin/purchases/proofs" files={files} onChange={(next) => { setFiles(next); attach.mutate(next.map((file) => file.id)); }} label="+ Adjuntar" />}
        {attach.error && <Alert>{errorMessage(attach.error)}</Alert>}
      </div>
    </Card>
  );
}

function CancelPurchase({ purchase, onDone }: { purchase: PurchaseView; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const cancel = useMutation({ mutationFn: () => http.post(`/api/admin/purchases/${purchase.id}/cancel`, { reason }), onSuccess: onDone });
  return (
    <Card title="Cancelar adquisición">
      <div className="space-y-3">
        <p className="text-xs text-muted">Los encargos vuelven a «por encargar» para pedirlos a otro proveedor.</p>
        <TextField label="Motivo" value={reason} onChange={(event) => setReason(event.target.value)} />
        {cancel.error && <Alert>{errorMessage(cancel.error)}</Alert>}
        <Button variant="danger" disabled={reason.trim().length < 5 || cancel.isPending} onClick={() => cancel.mutate()}>Cancelar adquisición</Button>
      </div>
    </Card>
  );
}

/**
 * Pagos al proveedor: se anotan cuando ocurren (el momento y la forma siguen abiertos, P-09).
 * Cada pago es un egreso en finanzas; uno mal anotado se anula, no se borra.
 */
function SupplierPaymentsCard({ purchase, canWrite, onDone }: { purchase: PurchaseView; canWrite: boolean; onDone: () => void }) {
  const key = useIdempotencyKey();
  const remaining = BigInt(purchase.totalCostCents) - BigInt(purchase.supplierPaidCents);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(hondurasToday);
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [proofs, setProofs] = useState<FileView[]>([]);
  const register = useMutation({
    mutationFn: () => http.post<PurchaseView>(`/api/admin/purchases/${purchase.id}/supplier-payments`, {
      amount, paidAt, method, ...(reference.trim() ? { reference: reference.trim() } : {}), proofFileIds: proofs.map((proof) => proof.id)
    }, { idempotencyKey: key.current() }),
    onSuccess: () => { key.renew(); setOpen(false); setAmount(""); setReference(""); setProofs([]); onDone(); }
  });
  const canPay = canWrite && purchase.status !== "CANCELLED" && remaining > 0n;
  return (
    <Card title="Pagos al proveedor">
      <dl className="mb-3 space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Pagado</dt><dd className="font-semibold tabular-nums">{formatCents(purchase.supplierPaidCents)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Pendiente</dt><dd className={`font-semibold tabular-nums ${remaining > 0n ? "text-warning" : "text-success"}`}>{formatCents(remaining.toString())}</dd></div>
      </dl>
      <ul className="space-y-3 text-sm">
        {purchase.supplierPayments.map((payment) => <SupplierPaymentRow key={payment.id} purchaseId={purchase.id} payment={payment} canWrite={canWrite} onDone={onDone} />)}
      </ul>
      {canPay && !open && <Button variant="secondary" className="mt-3" onClick={() => { setAmount(centsToInput(remaining.toString())); setOpen(true); }}>Registrar pago</Button>}
      {open && (
        <div className="mt-3 space-y-3">
          <TextField label="Monto pagado (L)" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
          <TextField label="Fecha del pago" type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} />
          <SelectField label="Método" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{PAYMENT_METHOD_LABELS[value]}</option>)}
          </SelectField>
          <TextField label="Referencia (opcional)" value={reference} onChange={(event) => setReference(event.target.value)} />
          <ProofUpload endpoint="/api/admin/purchases/proofs" files={proofs} onChange={setProofs} />
          {register.error && <Alert>{errorMessage(register.error)}</Alert>}
          <div className="flex gap-2">
            <Button disabled={register.isPending || amount.trim() === ""} onClick={() => register.mutate()}>Guardar pago</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>Volver</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function SupplierPaymentRow({ purchaseId, payment, canWrite, onDone }: { purchaseId: string; payment: SupplierPaymentView; canWrite: boolean; onDone: () => void }) {
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const voidPayment = useMutation({ mutationFn: () => http.post(`/api/admin/purchases/${purchaseId}/supplier-payments/${payment.id}/void`, { reason }), onSuccess: () => { setVoiding(false); onDone(); } });
  const voided = payment.status === "VOIDED";
  return (
    <li>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`font-semibold tabular-nums ${voided ? "text-muted line-through" : ""}`}>{formatCents(payment.amountCents)}</p>
          <p className="text-xs text-muted">{formatDate(payment.paidAt)} · {PAYMENT_METHOD_LABELS[payment.method as PaymentMethod] ?? payment.method}{payment.reference && ` · ${payment.reference}`}</p>
          {payment.proofs.map((proof, index) => <a key={proof.fileId} href={proof.url} target="_blank" rel="noreferrer" className="mr-3 text-xs text-accent">Comprobante {index + 1}</a>)}
          {voided && <p className="text-xs text-accent">Anulado: {payment.voidReason}</p>}
        </div>
        {!voided && canWrite && !voiding && <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setVoiding(true)}>Anular</Button>}
      </div>
      {voiding && (
        <div className="mt-2 space-y-2">
          <TextField label="Motivo de la anulación" value={reason} onChange={(event) => setReason(event.target.value)} />
          {voidPayment.error && <Alert>{errorMessage(voidPayment.error)}</Alert>}
          <div className="flex gap-2">
            <Button variant="danger" disabled={reason.trim().length < 5 || voidPayment.isPending} onClick={() => voidPayment.mutate()}>Anular pago</Button>
            <Button variant="ghost" onClick={() => setVoiding(false)}>Volver</Button>
          </div>
        </div>
      )}
    </li>
  );
}
