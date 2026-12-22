import type { DashboardView, SalesReportView } from "@goat2caps/shared";
import type { PipelineStage } from "mongoose";
import { InventoryModel, OrderModel, PaymentModel } from "../../models/index.js";
import { hondurasDayStart, hondurasRange, hondurasToday } from "../../services/ledger.js";

const IN_PROGRESS = ["CONFIRMED", "IN_ACQUISITION", "AWAITING_BALANCE", "READY_FOR_DELIVERY", "IN_DELIVERY"];

/** Momento en que un pedido pasó a «Entregado» (del historial de estados). */
const deliveredAtStage: PipelineStage = {
  $addFields: {
    deliveredAt: {
      $first: { $map: { input: { $filter: { input: "$statusHistory", cond: { $eq: ["$$this.to", "DELIVERED"] } } }, in: "$$this.at" } }
    }
  }
};

async function verifiedIncome(start: Date, end: Date, type?: "DEPOSIT") {
  const match: Record<string, unknown> = { status: "VERIFIED", verifiedAt: { $gte: start, $lt: end } };
  if (type) match.type = type;
  const [row] = await PaymentModel.aggregate<{ total: bigint }>([{ $match: match }, { $group: { _id: null, total: { $sum: "$amountCents" } } }]);
  return row?.total ?? 0n;
}

/**
 * Pedidos entregados en el rango, su importe y el margen bruto estimado (precio − costo de cada
 * línea cuando se conoce; P-25). Las líneas sin costo se informan aparte, no se inventan.
 */
async function delivered(start: Date, end: Date) {
  const [row] = await OrderModel.aggregate<{ orders: number; amount: bigint; margin: bigint; withoutCost: number }>([
    { $match: { status: "DELIVERED" } },
    deliveredAtStage,
    { $match: { deliveredAt: { $gte: start, $lt: end } } },
    { $unwind: "$items" },
    {
      $group: {
        _id: null,
        orderIds: { $addToSet: "$_id" },
        amount: { $sum: "$items.lineTotalCents" },
        margin: { $sum: { $cond: [{ $eq: ["$items.unitCostCents", null] }, { $toLong: 0 }, { $subtract: ["$items.lineTotalCents", { $multiply: ["$items.unitCostCents", "$items.quantity"] }] }] } },
        withoutCost: { $sum: { $cond: [{ $eq: ["$items.unitCostCents", null] }, 1, 0] } }
      }
    },
    { $project: { orders: { $size: "$orderIds" }, amount: 1, margin: 1, withoutCost: 1 } }
  ]);
  return { orders: row?.orders ?? 0, amount: row?.amount ?? 0n, margin: row?.margin ?? 0n, withoutCost: row?.withoutCost ?? 0 };
}

async function topProducts(match: Record<string, unknown>, extra: PipelineStage[] = [], limit = 5) {
  return OrderModel.aggregate<{ _id: string; name: string; code: string; quantity: number; amount: bigint }>([
    { $match: match },
    ...extra,
    { $unwind: "$items" },
    { $group: { _id: "$items.productId", name: { $first: "$items.productSnapshot.name" }, code: { $first: "$items.productSnapshot.code" }, quantity: { $sum: "$items.quantity" }, amount: { $sum: "$items.lineTotalCents" } } },
    { $sort: { quantity: -1, name: 1 } },
    { $limit: limit }
  ]);
}

export async function dashboard(now = new Date()): Promise<DashboardView> {
  const today = hondurasToday(now);
  const dayStart = hondurasDayStart(today);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const month = hondurasRange(undefined, undefined, now);

  const [
    incomeToday, incomeMonth, depositsMonth, deliveredToday, deliveredMonth, newOrders, cancellations,
    statusCounts, withOnDemand, outstanding, paymentsToVerify, stock, topDelivered, topRequested
  ] = await Promise.all([
    verifiedIncome(dayStart, dayEnd),
    verifiedIncome(month.start, month.end),
    verifiedIncome(month.start, month.end, "DEPOSIT"),
    delivered(dayStart, dayEnd),
    delivered(month.start, month.end),
    OrderModel.countDocuments({ createdAt: { $gte: dayStart, $lt: dayEnd } }),
    OrderModel.countDocuments({ "cancellation.cancelledAt": { $gte: month.start, $lt: month.end } }),
    OrderModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    OrderModel.countDocuments({ status: { $in: ["REGISTERED", ...IN_PROGRESS] }, "items.fulfillment": "ON_DEMAND" }),
    OrderModel.aggregate<{ balance: bigint; pending: bigint }>([
      { $match: { status: { $nin: ["CANCELLED", "DELIVERED"] } } },
      { $group: { _id: null, balance: { $sum: "$balanceDueCents" }, pending: { $sum: "$pendingVerificationCents" } } }
    ]),
    PaymentModel.countDocuments({ status: "SUBMITTED" }),
    InventoryModel.aggregate<{ products: number; available: number; reserved: number }>([
      { $group: { _id: null, products: { $sum: { $cond: [{ $gt: ["$available", 0] }, 1, 0] } }, available: { $sum: "$available" }, reserved: { $sum: "$reserved" } } }
    ]),
    topProducts({ status: "DELIVERED" }, [deliveredAtStage, { $match: { deliveredAt: { $gte: month.start, $lt: month.end } } }]),
    // «Más solicitados» = todos los pedidos registrados en el mes, incluso cancelados (definición provisional, P-24).
    topProducts({ createdAt: { $gte: month.start, $lt: month.end } })
  ]);
  const count = (status: string) => statusCounts.find((row) => row._id === status)?.count ?? 0;

  return {
    generatedAt: now.toISOString(),
    today: { date: today, verifiedIncomeCents: incomeToday.toString(), deliveredOrders: deliveredToday.orders, deliveredAmountCents: deliveredToday.amount.toString(), newOrders },
    month: {
      label: month.from.slice(0, 7),
      verifiedIncomeCents: incomeMonth.toString(),
      depositsVerifiedCents: depositsMonth.toString(),
      deliveredOrders: deliveredMonth.orders,
      deliveredAmountCents: deliveredMonth.amount.toString(),
      estimatedGrossMarginCents: deliveredMonth.margin.toString(),
      linesWithoutCost: deliveredMonth.withoutCost,
      cancellations
    },
    orders: {
      awaitingDeposit: count("REGISTERED"),
      inProgress: IN_PROGRESS.reduce((sum, status) => sum + count(status), 0),
      withOnDemand,
      awaitingBalance: count("AWAITING_BALANCE"),
      readyForDelivery: count("READY_FOR_DELIVERY")
    },
    money: {
      customerBalancesCents: (outstanding[0]?.balance ?? 0n).toString(),
      pendingVerificationCents: (outstanding[0]?.pending ?? 0n).toString(),
      paymentsToVerify
    },
    inventory: { productsInStock: stock[0]?.products ?? 0, unitsAvailable: stock[0]?.available ?? 0, unitsReserved: stock[0]?.reserved ?? 0 },
    topDelivered: topDelivered.map((row) => ({ productId: row._id.toString(), name: row.name, quantity: row.quantity })),
    topRequested: topRequested.map((row) => ({ productId: row._id.toString(), name: row.name, quantity: row.quantity }))
  };
}

/** Reporte de un periodo (por defecto, el mes en curso). */
export async function salesReport(query: { from?: string | undefined; to?: string | undefined }): Promise<SalesReportView> {
  const range = hondurasRange(query.from, query.to);
  const inRange = { $gte: range.start, $lt: range.end };
  const [deliveredSummary, registered, cancelled, income, deliveredProducts, requestedProducts, departments] = await Promise.all([
    delivered(range.start, range.end),
    OrderModel.countDocuments({ createdAt: inRange }),
    OrderModel.countDocuments({ "cancellation.cancelledAt": inRange }),
    verifiedIncome(range.start, range.end),
    topProducts({ status: "DELIVERED" }, [deliveredAtStage, { $match: { deliveredAt: inRange } }], 50),
    topProducts({ createdAt: inRange }, [], 50),
    OrderModel.aggregate<{ _id: string | null; count: number }>([
      { $match: { status: "DELIVERED" } },
      deliveredAtStage,
      { $match: { deliveredAt: inRange } },
      { $lookup: { from: "customers", localField: "customerId", foreignField: "_id", as: "customer" } },
      { $group: { _id: { $first: "$customer.department" }, count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ])
  ]);
  const products = new Map<string, SalesReportView["byProduct"][number]>();
  for (const row of requestedProducts) {
    products.set(row._id.toString(), { productId: row._id.toString(), code: row.code, name: row.name, delivered: 0, requested: row.quantity, deliveredAmountCents: "0" });
  }
  for (const row of deliveredProducts) {
    const current = products.get(row._id.toString()) ?? { productId: row._id.toString(), code: row.code, name: row.name, delivered: 0, requested: 0, deliveredAmountCents: "0" };
    current.delivered = row.quantity;
    current.deliveredAmountCents = row.amount.toString();
    products.set(row._id.toString(), current);
  }
  return {
    from: range.from,
    to: range.to,
    deliveredOrders: deliveredSummary.orders,
    deliveredAmountCents: deliveredSummary.amount.toString(),
    estimatedGrossMarginCents: deliveredSummary.margin.toString(),
    linesWithoutCost: deliveredSummary.withoutCost,
    registeredOrders: registered,
    cancelledOrders: cancelled,
    verifiedIncomeCents: income.toString(),
    byProduct: Array.from(products.values()).sort((a, b) => b.delivered - a.delivered || b.requested - a.requested),
    byDepartment: departments.map((row) => ({ department: row._id ?? "Sin dato", deliveredOrders: row.count }))
  };
}
