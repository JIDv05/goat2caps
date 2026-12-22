import { normalizeText, type ExpenseView, type Page } from "@goat2caps/shared";
import { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { AppError, conflict, notFound } from "../../errors/app-error.js";
import { ExpenseModel, FinancialMovementModel, SupplierModel, type ExpenseRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { hondurasRange, recordMovement, reverseMovement } from "../../services/ledger.js";
import { clientIdempotencyKey } from "../inventory/inventory.service.js";
import { assertFilesOfKind } from "../files/files.service.js";
import { userNames } from "../users/names.js";

type ExpenseDoc = ExpenseRecord & { _id: Types.ObjectId };
const proofUrl = (fileId: Types.ObjectId) => `/api/admin/expenses/proofs/${fileId.toString()}`;

export async function createExpense(input: {
  category: string; description: string; amount: bigint; spentAt: string; method: string;
  reference?: string | undefined; supplierId?: string | undefined; proofFileIds?: string[] | undefined;
}, clientKey: string, actor: Actor): Promise<ExpenseView> {
  // Un reintento con la misma clave devuelve el gasto ya registrado en lugar de duplicarlo.
  const idempotencyKey = `expense:${clientIdempotencyKey(actor, clientKey)}`;
  const previous = await FinancialMovementModel.findOne({ idempotencyKey }).select("expenseId").lean();
  if (previous?.expenseId) return getExpense(previous.expenseId.toString());
  if (input.proofFileIds?.length) await assertFilesOfKind(input.proofFileIds, "EXPENSE_PROOF");
  const id = await inTransaction(async (session) => {
    if (input.supplierId && !(await SupplierModel.exists({ _id: input.supplierId }).session(session))) {
      throw new AppError(400, "INVALID_SUPPLIER", "El proveedor no existe");
    }
    const spentAt = new Date(`${input.spentAt}T12:00:00-06:00`);
    const expense = new ExpenseModel({
      code: await nextCode("GAS", { yearly: true, session }),
      category: input.category,
      categoryKey: normalizeText(input.category),
      description: input.description,
      amountCents: input.amount,
      spentAt,
      method: input.method,
      reference: input.reference || null,
      supplierId: input.supplierId ? new Types.ObjectId(input.supplierId) : null,
      proofFileIds: (input.proofFileIds ?? []).map((fileId) => new Types.ObjectId(fileId)),
      status: "ACTIVE",
      createdBy: actor.userId
    });
    const movement = await recordMovement({
      type: "EXPENSE_OUT", direction: "OUT", amountCents: input.amount, occurredAt: spentAt, expenseId: expense._id,
      description: `Gasto ${expense.code}: ${input.category} — ${input.description}`, idempotencyKey
    }, actor, session);
    expense.financialMovementId = movement._id;
    await expense.save({ session });
    await writeAudit(actor, { action: "expense.created", entity: "expense", entityId: expense._id, after: { code: expense.code, category: input.category, amountCents: input.amount.toString() } }, session);
    return expense._id;
  });
  return getExpense(id.toString());
}

/** Anular un gasto mal registrado: el egreso original queda y se agrega su anulación. */
export async function voidExpense(id: string, reason: string, actor: Actor): Promise<ExpenseView> {
  await inTransaction(async (session) => {
    const expense = await ExpenseModel.findById(id).session(session);
    if (!expense) throw notFound("El gasto no existe");
    if (expense.status === "VOIDED") throw conflict("ALREADY_VOIDED", "El gasto ya está anulado");
    if (expense.financialMovementId) await reverseMovement(expense.financialMovementId, reason, actor, session);
    expense.status = "VOIDED";
    expense.voidReason = reason;
    expense.voidedBy = actor.userId;
    expense.voidedAt = new Date();
    await expense.save({ session });
    await writeAudit(actor, { action: "expense.voided", entity: "expense", entityId: expense._id, reason, after: { code: expense.code, amountCents: expense.amountCents.toString() } }, session);
  });
  return getExpense(id);
}

async function toViews(expenses: ExpenseDoc[]): Promise<ExpenseView[]> {
  const suppliers = await SupplierModel.find({ _id: { $in: expenses.map((expense) => expense.supplierId).filter(Boolean) } }).select("tradeName").lean();
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier.tradeName]));
  const names = await userNames(expenses.map((expense) => expense.createdBy));
  return expenses.map((expense) => ({
    id: expense._id.toString(),
    code: expense.code,
    category: expense.category,
    description: expense.description,
    amountCents: expense.amountCents.toString(),
    spentAt: expense.spentAt.toISOString().slice(0, 10),
    method: expense.method,
    reference: expense.reference,
    supplier: expense.supplierId ? { id: expense.supplierId.toString(), name: supplierById.get(expense.supplierId.toString()) ?? "" } : null,
    proofs: expense.proofFileIds.map((fileId) => ({ fileId: fileId.toString(), url: proofUrl(fileId) })),
    status: expense.status,
    voidReason: expense.voidReason,
    createdBy: expense.createdBy ? names.get(expense.createdBy.toString()) ?? null : null,
    createdAt: expense.createdAt.toISOString()
  }));
}

export async function getExpense(id: string): Promise<ExpenseView> {
  const expense = await ExpenseModel.findById(id).lean();
  if (!expense) throw notFound("El gasto no existe");
  return (await toViews([expense]))[0]!;
}

export async function listExpenses(query: { page: number; limit: number; from?: string | undefined; to?: string | undefined; category?: string | undefined; status?: "ACTIVE" | "VOIDED" | undefined }): Promise<Page<ExpenseView>> {
  const range = hondurasRange(query.from, query.to);
  const filter: Record<string, unknown> = { spentAt: { $gte: range.start, $lt: range.end } };
  if (query.category) filter.categoryKey = normalizeText(query.category);
  if (query.status) filter.status = query.status;
  const [expenses, total] = await Promise.all([
    ExpenseModel.find(filter).sort({ spentAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    ExpenseModel.countDocuments(filter)
  ]);
  return { items: await toViews(expenses), page: query.page, limit: query.limit, total };
}

/** Categorías ya usadas, para sugerirlas al escribir (la lista oficial está pendiente, P-16). */
export async function expenseCategories(): Promise<string[]> {
  const rows = await ExpenseModel.aggregate<{ _id: string; name: string }>([
    { $sort: { createdAt: -1 } },
    { $group: { _id: "$categoryKey", name: { $first: "$category" } } },
    { $sort: { name: 1 } }
  ]);
  return rows.map((row) => row.name);
}
