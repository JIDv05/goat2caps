import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type FileView, type PaymentMethod, type PaymentView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useIdempotencyKey } from "../../../lib/idempotency.js";
import { centsToInput } from "../../../lib/money.js";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Tegucigalpa" }).format(new Date());

/** Anota un abono con su comprobante. Queda "por verificar" hasta compararlo con el banco. */
export function RegisterPaymentForm({ orderId, suggestedCents, onDone }: { orderId: string; suggestedCents: string; onDone: () => void }) {
  const key = useIdempotencyKey();
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [proofs, setProofs] = useState<FileView[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const register = useMutation({
    mutationFn: (body: Record<string, unknown>) => http.post<PaymentView>(`/api/admin/orders/${orderId}/payments`, body, { idempotencyKey: key.current() }),
    onSuccess: () => { key.renew(); setProofs([]); onDone(); }
  });

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setUploadError(null);
    try {
      const stored: FileView[] = [];
      for (const file of Array.from(files).slice(0, 5 - proofs.length)) stored.push(await http.upload<FileView>("/api/admin/payments/proofs", file));
      setProofs([...proofs, ...stored]);
    } catch (error) {
      setUploadError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    register.mutate({
      amount: text("amount"), method, paidAt: text("paidAt"), bankName: text("bankName"), bankReference: text("bankReference"),
      proofFileIds: proofs.map((proof) => proof.id), notes: text("notes")
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {(register.error || uploadError) && <Alert>{uploadError ?? errorMessage(register.error)}</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Monto (L)" name="amount" defaultValue={centsToInput(suggestedCents)} inputMode="decimal" required />
        <SelectField label="Método" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{PAYMENT_METHOD_LABELS[value]}</option>)}
        </SelectField>
        <TextField label="Fecha del pago" name="paidAt" type="date" defaultValue={today()} required />
        {method === "BANK_TRANSFER" && (
          <>
            <TextField label="Banco" name="bankName" placeholder="BAC, Atlántida, Ficohsa…" />
            <TextField label="Referencia" name="bankReference" required />
          </>
        )}
        <TextField label="Notas" name="notes" />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="cursor-pointer rounded-md border border-dashed border-line px-4 py-2 text-xs font-semibold uppercase text-muted hover:border-accent hover:text-paper">
          {uploading ? "Subiendo…" : "+ Comprobante (foto o PDF)"}
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="sr-only" onChange={(event) => void upload(event.target.files)} disabled={uploading} />
        </label>
        {proofs.map((proof, index) => (
          <a key={proof.id} href={proof.url} target="_blank" rel="noreferrer" className="text-accent">Comprobante {index + 1}</a>
        ))}
        {method === "BANK_TRANSFER" && proofs.length === 0 && <span className="text-xs text-muted">Obligatorio en transferencias</span>}
      </div>
      <Button type="submit" disabled={register.isPending || uploading}>Registrar abono</Button>
    </form>
  );
}
