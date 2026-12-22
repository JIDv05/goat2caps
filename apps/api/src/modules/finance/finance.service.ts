import type { FinanceSummaryView, FinancialMovementTypeValue, FinancialMovementView, Page } from "@goat2caps/shared";
import { ExpenseModel, FinancialMovementModel, OrderModel, PurchaseModel } from "../../models/index.js";
import { hondurasRange } from "../../services/ledger.js";
import { userNames } from "../users/names.js";

const sumOf = (rows: Array<{ total: bigint }>) => rows[0]?.total ?? 0n;

/** Libro financiero de un periodo, con cada anulación enlazada a su movimiento original. */
export async function listMovements(query: { page: number; limit: number; from?: string | undefined; to?: string | undefined; type?: FinancialMovementTypeValue | undefined }): Promise<Page<FinancialMovementView>> {
  const range = hondurasRange(query.from, query.to);
  const filter: Record<string, unknown> = { occurredAt: { $gte: range.start, $lt: range.end } };
  if (query.type) filter.type = query.type;
  const [movements, total] = await Promise.all([
    FinancialMovementModel.find(filter).sort({ occurredAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    FinancialMovementModel.countDocuments(filter)
  ]);
  const reversed = new Set((await FinancialMovementModel.find({ reversesMovementId: { $in: movements.map((movement) => movement._id) } }).select("reversesMovementId").lean())
    .map((movement) => movement.reversesMovementId!.toString()));
  const names = await userNames(movements.map((movement) => movement.recordedBy));
  return {
    items: movements.map((movement) => ({
      id: movement._id.toString(),
      type: movement.type,
      direction: movement.direction,
      amountCents: movement.amountCents.toString(),
      occurredAt: movement.occurredAt.toISOString(),
      description: movement.description,
      reversesMovementId: movement.reversesMovementId?.toString() ?? null,
      reversed: reversed.has(movement._id.toString()),
      links: { orderId: movement.orderId?.toString() ?? null, purchaseId: movement.purchaseId?.toString() ?? null, expenseId: movement.expenseId?.toString() ?? null },
      recordedBy: movement.recordedBy ? names.get(movement.recordedBy.toString()) ?? null : null,
      createdAt: movement.createdAt.toISOString()
    })),
    page: query.page,
    limit: query.limit,
    total
  };
}

/**
 * Caja del periodo: lo que realmente entró y salió según el libro. Las anulaciones restan del tipo
 * que anulan (un gasto anulado no cuenta como gasto). Lo pendiente es una foto del momento actual.
 */
export async function financeSummary(query: { from?: string | undefined; to?: string | undefined }): Promise<FinanceSummaryView> {
  const range = hondurasRange(query.from, query.to);
  const byType = await FinancialMovementModel.aggregate<{ _id: string; total: bigint }>([
    { $match: { occurredAt: { $gte: range.start, $lt: range.end } } },
    { $lookup: { from: "financial_movements", localField: "reversesMovementId", foreignField: "_id", as: "original" } },
    {
      $project: {
        effectiveType: { $ifNull: [{ $first: "$original.type" }, "$type"] },
        signed: { $cond: [{ $eq: ["$type", "REVERSAL"] }, { $multiply: ["$amountCents", { $toLong: -1 }] }, "$amountCents"] }
      }
    },
    { $group: { _id: "$effectiveType", total: { $sum: "$signed" } } }
  ]);
  const total = (type: string) => byType.find((row) => row._id === type)?.total ?? 0n;
  const customerIn = total("CUSTOMER_PAYMENT_IN");
  const refundsOut = total("CUSTOMER_REFUND_OUT");
  const supplierOut = total("SUPPLIER_PAYMENT_OUT");
  const expensesOut = total("EXPENSE_OUT");

  const [categories, balances, pending, payables] = await Promise.all([
    ExpenseModel.aggregate<{ _id: string; total: bigint }>([
      { $match: { status: "ACTIVE", spentAt: { $gte: range.start, $lt: range.end } } },
      { $group: { _id: "$category", total: { $sum: "$amountCents" } } },
      { $sort: { total: -1 } }
    ]),
    OrderModel.aggregate<{ total: bigint }>([
      { $match: { status: { $nin: ["CANCELLED", "DELIVERED"] } } },
      { $group: { _id: null, total: { $sum: "$balanceDueCents" } } }
    ]),
    OrderModel.aggregate<{ total: bigint }>([{ $group: { _id: null, total: { $sum: "$pendingVerificationCents" } } }]),
    PurchaseModel.aggregate<{ total: bigint }>([
      { $match: { status: { $ne: "CANCELLED" } } },
      {
        $project: {
          due: {
            $subtract: ["$totalCostCents", {
              $sum: { $map: { input: { $filter: { input: { $ifNull: ["$supplierPayments", []] }, cond: { $eq: ["$$this.status", "ACTIVE"] } } }, in: "$$this.amountCents" } }
            }]
          }
        }
      },
      { $group: { _id: null, total: { $sum: "$due" } } }
    ])
  ]);

  return {
    from: range.from,
    to: range.to,
    customerPaymentsInCents: customerIn.toString(),
    customerRefundsOutCents: refundsOut.toString(),
    supplierPaymentsOutCents: supplierOut.toString(),
    expensesOutCents: expensesOut.toString(),
    netCents: (customerIn - refundsOut - supplierOut - expensesOut).toString(),
    expensesByCategory: categories.map((row) => ({ category: row._id, amountCents: row.total.toString() })),
    outstanding: {
      customerBalancesCents: sumOf(balances).toString(),
      pendingVerificationCents: sumOf(pending).toString(),
      supplierPayablesCents: sumOf(payables).toString()
    }
  };
}
