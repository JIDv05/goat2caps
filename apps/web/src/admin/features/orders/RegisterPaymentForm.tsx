import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type FileView, type PaymentMethod, type PaymentView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert } from "../../../components/ui/Feedback.js";
import { ProofUpload } from "../../../components/ui/ProofUpload.js";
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
  const register = useMutation({
    mutationFn: (body: Record<string, unknown>) => http.post<PaymentView>(`/api/admin/orders/${orderId}/payments`, body, { idempotencyKey: key.current() }),
    onSuccess: () => { key.renew(); setProofs([]); onDone(); }
  });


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
      {register.error && <Alert>{errorMessage(register.error)}</Alert>}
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
      <ProofUpload endpoint="/api/admin/payments/proofs" files={proofs} onChange={setProofs} />
      {method === "BANK_TRANSFER" && proofs.length === 0 && <p className="text-xs text-muted">El comprobante es obligatorio en transferencias.</p>}
      <Button type="submit" disabled={register.isPending}>Registrar abono</Button>
    </form>
  );
}
