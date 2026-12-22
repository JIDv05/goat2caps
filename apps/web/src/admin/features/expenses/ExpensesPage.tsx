import { useState, type FormEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, PERMISSIONS, type ExpenseView, type FileView, type Page, type PaymentMethod, type SupplierView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, Notice, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { SelectField, TextField } from "../../../components/ui/Field.js";
import { currentMonth, PeriodFilter, periodQuery, type Period } from "../../../components/ui/PeriodFilter.js";
import { ProofUpload } from "../../../components/ui/ProofUpload.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatDate, hondurasToday } from "../../../lib/dates.js";
import { useIdempotencyKey } from "../../../lib/idempotency.js";
import { formatCents } from "../../../lib/money.js";

export function ExpensesPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<Period>(currentMonth);
  const [category, setCategory] = useState("");
  const params = `${periodQuery(period)}&limit=100${category ? `&category=${encodeURIComponent(category)}` : ""}`;
  const expenses = useQuery({
    queryKey: ["admin", "expenses", params],
    queryFn: () => http.get<Page<ExpenseView>>(`/api/admin/expenses?${params}`),
    placeholderData: keepPreviousData
  });
  const categories = useQuery({ queryKey: ["admin", "expenses", "categories"], queryFn: () => http.get<string[]>("/api/admin/expenses/categories") });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "expenses"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "finance"] });
  };
  const active = expenses.data?.items.filter((expense) => expense.status === "ACTIVE") ?? [];
  const total = active.reduce((sum, expense) => sum + BigInt(expense.amountCents), 0n);

  return (
    <>
      <PageHeader title="Gastos" description="Gastos operativos del negocio. Un gasto mal anotado no se borra: se anula y queda el registro." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <PeriodFilter value={period} onChange={setPeriod} />
            <SelectField label="Categoría" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">Todas</option>
              {categories.data?.map((name) => <option key={name} value={name}>{name}</option>)}
            </SelectField>
          </div>
          {expenses.isPending && <Spinner />}
          {expenses.error && <Alert>{errorMessage(expenses.error)}</Alert>}
          {expenses.data && (
            <>
              <p className="mb-3 text-sm text-muted">Total del periodo (sin anulados): <strong className="text-paper">{formatCents(total.toString())}</strong></p>
              <ul className="divide-y divide-line">
                {expenses.data.items.map((expense) => <ExpenseRow key={expense.id} expense={expense} canWrite={auth.can(PERMISSIONS.EXPENSES_WRITE)} onChanged={refresh} />)}
              </ul>
              {expenses.data.items.length === 0 && <p className="py-6 text-sm text-muted">No hay gastos en este periodo.</p>}
            </>
          )}
        </Card>
        {auth.can(PERMISSIONS.EXPENSES_WRITE) && <NewExpenseForm categories={categories.data ?? []} onDone={refresh} />}
      </div>
    </>
  );
}

function ExpenseRow({ expense, canWrite, onChanged }: { expense: ExpenseView; canWrite: boolean; onChanged: () => void }) {
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const voidExpense = useMutation({ mutationFn: () => http.post(`/api/admin/expenses/${expense.id}/void`, { reason }), onSuccess: () => { setVoiding(false); onChanged(); } });
  const voided = expense.status === "VOIDED";
  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-48 flex-1">
          <p className={`font-semibold ${voided ? "text-muted line-through" : ""}`}>{expense.description}</p>
          <p className="text-xs text-muted">
            {expense.code} · {formatDate(expense.spentAt)} · {expense.category} · {PAYMENT_METHOD_LABELS[expense.method as PaymentMethod] ?? expense.method}
            {expense.reference && ` · Ref. ${expense.reference}`}{expense.supplier && ` · ${expense.supplier.name}`}
          </p>
          {expense.proofs.length > 0 && (
            <p className="mt-1 flex gap-3 text-xs">{expense.proofs.map((proof, index) => <a key={proof.fileId} href={proof.url} target="_blank" rel="noreferrer" className="text-accent">Comprobante {index + 1}</a>)}</p>
          )}
          {voided && <p className="mt-1 text-xs text-accent">Anulado: {expense.voidReason}</p>}
        </div>
        <span className={`font-semibold tabular-nums ${voided ? "text-muted line-through" : ""}`}>{formatCents(expense.amountCents)}</span>
        {voided ? <Badge>Anulado</Badge> : canWrite && !voiding && <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setVoiding(true)}>Anular</Button>}
      </div>
      {voiding && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1"><TextField label={`Motivo para anular ${expense.code}`} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
          <Button variant="danger" disabled={reason.trim().length < 5 || voidExpense.isPending} onClick={() => voidExpense.mutate()}>Confirmar anulación</Button>
          <Button variant="ghost" onClick={() => setVoiding(false)}>Volver</Button>
          {voidExpense.error && <Alert>{errorMessage(voidExpense.error)}</Alert>}
        </div>
      )}
    </li>
  );
}

function NewExpenseForm({ categories, onDone }: { categories: string[]; onDone: () => void }) {
  const key = useIdempotencyKey();
  const [proofs, setProofs] = useState<FileView[]>([]);
  const [formKey, setFormKey] = useState(0);
  const suppliers = useQuery({ queryKey: ["admin", "suppliers", "active"], queryFn: () => http.get<Page<SupplierView>>("/api/admin/suppliers?active=true&limit=100") });
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => http.post<ExpenseView>("/api/admin/expenses", body, { idempotencyKey: key.current() }),
    onSuccess: () => { key.renew(); setProofs([]); setFormKey((value) => value + 1); onDone(); }
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const body: Record<string, unknown> = {
      category: text("category"), description: text("description"), amount: text("amount"), spentAt: text("spentAt"),
      method: text("method"), proofFileIds: proofs.map((proof) => proof.id)
    };
    if (text("reference")) body.reference = text("reference");
    if (text("supplierId")) body.supplierId = text("supplierId");
    create.mutate(body);
  }

  return (
    <Card title="Registrar gasto">
      <form key={formKey} onSubmit={onSubmit} className="space-y-3">
        {create.error && <Alert>{errorMessage(create.error)}</Alert>}
        {create.isSuccess && <Notice>Gasto {create.data.code} registrado.</Notice>}
        <TextField label="Categoría" name="category" list="expense-categories" required hint="Escribe una nueva o elige una usada antes." />
        <datalist id="expense-categories">{categories.map((name) => <option key={name} value={name} />)}</datalist>
        <TextField label="Descripción" name="description" required />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Monto (L)" name="amount" inputMode="decimal" required />
          <TextField label="Fecha" name="spentAt" type="date" defaultValue={hondurasToday()} required />
        </div>
        <SelectField label="Método" name="method" defaultValue="CASH">
          {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{PAYMENT_METHOD_LABELS[value]}</option>)}
        </SelectField>
        <TextField label="Referencia (opcional)" name="reference" />
        <SelectField label="Proveedor (opcional)" name="supplierId" defaultValue="">
          <option value="">Ninguno</option>
          {suppliers.data?.items.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.tradeName}</option>)}
        </SelectField>
        <ProofUpload endpoint="/api/admin/expenses/proofs" files={proofs} onChange={setProofs} />
        <Button type="submit" disabled={create.isPending}>Registrar gasto</Button>
      </form>
    </Card>
  );
}
