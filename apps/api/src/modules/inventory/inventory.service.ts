import {
  type InventoryMovementType, type InventoryMovementView, type InventoryRowView, type Page
} from "@goat2caps/shared";
import { Types, type ClientSession } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { AppError, conflict, notFound } from "../../errors/app-error.js";
import { InventoryModel, InventoryMovementModel, ProductModel, UserModel } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";

/**
 * Cómo cambia cada movimiento las existencias y qué condición debe cumplirse. La condición va en
 * el filtro de la actualización: si dos operaciones compiten por la última unidad, solo una
 * coincide (protección contra sobreventa, INT-06).
 */
const EFFECTS: Record<InventoryMovementType, { available: number; reserved: number; requires: "available" | "reserved" | null }> = {
  ENTRY: { available: 1, reserved: 0, requires: null },
  PURCHASE_RECEIPT: { available: 1, reserved: 0, requires: null },
  ADJUSTMENT_IN: { available: 1, reserved: 0, requires: null },
  ADJUSTMENT_OUT: { available: -1, reserved: 0, requires: "available" },
  RESERVE: { available: -1, reserved: 1, requires: "available" },
  RELEASE: { available: 1, reserved: -1, requires: "reserved" },
  SALE_OUT: { available: 0, reserved: -1, requires: "reserved" }
};

export interface MovementInput {
  productId: Types.ObjectId;
  type: InventoryMovementType;
  quantity: number;
  idempotencyKey: string;
  unitCostCents?: bigint | null;
  reason?: string | null;
  orderId?: Types.ObjectId | null;
  orderItemId?: Types.ObjectId | null;
  purchaseId?: Types.ObjectId | null;
}

/** Crea el registro de existencias de un producto nuevo (en la misma transacción que el producto). */
export async function createInventoryFor(productId: Types.ObjectId, session: ClientSession): Promise<void> {
  await InventoryModel.create([{ productId, variantId: null, available: 0, reserved: 0 }], { session });
}

/**
 * Aplica un movimiento dentro de una transacción existente. Idempotente: si ya se registró un
 * movimiento con la misma clave, lo devuelve sin volver a aplicarlo. Lo usan entradas y ajustes
 * del panel y, en las siguientes fases, pedidos (reserva/liberación/salida) y adquisiciones.
 */
export async function applyMovement(input: MovementInput, actor: Actor, session: ClientSession) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new AppError(400, "INVALID_QUANTITY", "La cantidad debe ser un entero mayor que cero");
  const previous = await InventoryMovementModel.findOne({ idempotencyKey: input.idempotencyKey }).session(session).lean();
  if (previous) {
    if (!previous.productId.equals(input.productId) || previous.type !== input.type || previous.quantity !== input.quantity) {
      throw conflict("IDEMPOTENCY_KEY_REUSED", "La clave de la operación ya se usó con otros datos");
    }
    return { movement: previous, replayed: true };
  }

  const effect = EFFECTS[input.type];
  const filter: Record<string, unknown> = { productId: input.productId, variantId: null };
  if (effect.requires) filter[effect.requires] = { $gte: input.quantity };
  const updated = await InventoryModel.findOneAndUpdate(
    filter,
    { $inc: { available: effect.available * input.quantity, reserved: effect.reserved * input.quantity } },
    { new: true, session }
  ).lean();
  if (!updated) {
    const exists = await InventoryModel.exists({ productId: input.productId, variantId: null }).session(session);
    if (!exists) throw notFound("El producto no tiene registro de existencias");
    throw conflict(
      effect.requires === "reserved" ? "INSUFFICIENT_RESERVED" : "INSUFFICIENT_STOCK",
      effect.requires === "reserved" ? "No hay suficientes unidades reservadas" : "No hay suficientes unidades disponibles",
      { requested: input.quantity }
    );
  }

  const [movement] = await InventoryMovementModel.create([{
    productId: input.productId,
    variantId: null,
    type: input.type,
    quantity: input.quantity,
    availableBefore: updated.available - effect.available * input.quantity,
    availableAfter: updated.available,
    reservedBefore: updated.reserved - effect.reserved * input.quantity,
    reservedAfter: updated.reserved,
    unitCostCents: input.unitCostCents ?? null,
    reason: input.reason ?? null,
    orderId: input.orderId ?? null,
    orderItemId: input.orderItemId ?? null,
    purchaseId: input.purchaseId ?? null,
    idempotencyKey: input.idempotencyKey,
    recordedBy: actor.userId
  }], { session });
  if (!movement) throw new Error("Inventory movement was not created");
  return { movement: movement.toObject(), replayed: false };
}

/** Clave del cliente (cabecera Idempotency-Key) separada por usuario. */
export function clientIdempotencyKey(actor: Actor, key: string): string {
  return `${actor.userId?.toString() ?? "system"}:${key}`;
}

async function activeProduct(productId: string, session: ClientSession) {
  const product = await ProductModel.findById(productId).session(session).lean();
  if (!product) throw notFound("El producto no existe");
  return product;
}

export async function registerEntry(
  productId: string,
  input: { quantity: number; unitCost?: bigint | null | undefined; note?: string | undefined },
  idempotencyKey: string,
  actor: Actor
): Promise<InventoryMovementView> {
  const movement = await inTransaction(async (session) => {
    const product = await activeProduct(productId, session);
    const result = await applyMovement({
      productId: product._id, type: "ENTRY", quantity: input.quantity, unitCostCents: input.unitCost ?? null,
      reason: input.note ?? null, idempotencyKey: clientIdempotencyKey(actor, idempotencyKey)
    }, actor, session);
    if (!result.replayed) {
      await writeAudit(actor, {
        action: "inventory.entry_registered", entity: "product", entityId: product._id,
        after: { quantity: input.quantity, availableAfter: result.movement.availableAfter, unitCostCents: input.unitCost?.toString() ?? null }
      }, session);
    }
    return result.movement;
  });
  return (await toMovementViews([movement]))[0]!;
}

export async function registerAdjustment(
  productId: string,
  input: { direction: "IN" | "OUT"; quantity: number; reason: string },
  idempotencyKey: string,
  actor: Actor
): Promise<InventoryMovementView> {
  const movement = await inTransaction(async (session) => {
    const product = await activeProduct(productId, session);
    const result = await applyMovement({
      productId: product._id, type: input.direction === "IN" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
      quantity: input.quantity, reason: input.reason, idempotencyKey: clientIdempotencyKey(actor, idempotencyKey)
    }, actor, session);
    if (!result.replayed) {
      await writeAudit(actor, {
        action: "inventory.adjusted", entity: "product", entityId: product._id, reason: input.reason,
        before: { available: result.movement.availableBefore },
        after: { available: result.movement.availableAfter, direction: input.direction, quantity: input.quantity }
      }, session);
    }
    return result.movement;
  });
  return (await toMovementViews([movement]))[0]!;
}

type MovementDoc = Awaited<ReturnType<typeof applyMovement>>["movement"];

async function toMovementViews(movements: MovementDoc[]): Promise<InventoryMovementView[]> {
  const userIds = movements.map((movement) => movement.recordedBy).filter((id): id is Types.ObjectId => id !== null);
  const users = await UserModel.find({ _id: { $in: userIds } }).select("name").lean();
  const names = new Map(users.map((user) => [user._id.toString(), user.name]));
  return movements.map((movement) => ({
    id: movement._id.toString(),
    type: movement.type,
    quantity: movement.quantity,
    availableBefore: movement.availableBefore,
    availableAfter: movement.availableAfter,
    reservedBefore: movement.reservedBefore,
    reservedAfter: movement.reservedAfter,
    unitCostCents: movement.unitCostCents === null ? null : movement.unitCostCents.toString(),
    reason: movement.reason,
    recordedBy: movement.recordedBy ? { id: movement.recordedBy.toString(), name: names.get(movement.recordedBy.toString()) ?? "" } : null,
    createdAt: movement.createdAt.toISOString()
  }));
}

export async function listMovements(productId: string, page: { page: number; limit: number }): Promise<Page<InventoryMovementView>> {
  const filter = { productId: new Types.ObjectId(productId) };
  if (!(await ProductModel.exists({ _id: filter.productId }))) throw notFound("El producto no existe");
  const [movements, total] = await Promise.all([
    InventoryMovementModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page.page - 1) * page.limit).limit(page.limit).lean(),
    InventoryMovementModel.countDocuments(filter)
  ]);
  return { items: await toMovementViews(movements), page: page.page, limit: page.limit, total };
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Existencias de todos los productos con marca y código. */
export async function listInventory(query: {
  page: number; limit: number; q?: string | undefined; stock?: "any" | "available" | "empty" | "reserved" | undefined;
}): Promise<Page<InventoryRowView>> {
  const productMatch: Record<string, unknown> = {};
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()));
    productMatch.$or = [{ searchText: pattern }, { code: new RegExp(escapeRegex(query.q), "i") }];
  }
  const stockMatch: Record<string, unknown> = {};
  if (query.stock === "available") stockMatch["inventory.available"] = { $gt: 0 };
  if (query.stock === "empty") { stockMatch["inventory.available"] = 0; stockMatch["inventory.reserved"] = 0; }
  if (query.stock === "reserved") stockMatch["inventory.reserved"] = { $gt: 0 };

  const [result] = await ProductModel.aggregate<{ rows: Array<Record<string, any>>; total: Array<{ count: number }> }>([
    { $match: productMatch },
    { $lookup: { from: "inventories", localField: "_id", foreignField: "productId", as: "inventory" } },
    { $unwind: "$inventory" },
    { $match: stockMatch },
    { $lookup: { from: "brands", localField: "brandId", foreignField: "_id", as: "brand" } },
    { $sort: { name: 1, _id: 1 } },
    {
      $facet: {
        rows: [{ $skip: (query.page - 1) * query.limit }, { $limit: query.limit }],
        total: [{ $count: "count" }]
      }
    }
  ]);
  return {
    items: (result?.rows ?? []).map((row) => ({
      productId: row._id.toString(),
      code: row.code,
      name: row.name,
      brandName: row.brand?.[0]?.name ?? "",
      available: row.inventory.available,
      reserved: row.inventory.reserved,
      onHand: row.inventory.available + row.inventory.reserved,
      active: row.active,
      updatedAt: new Date(row.inventory.updatedAt).toISOString()
    })),
    page: query.page,
    limit: query.limit,
    total: result?.total[0]?.count ?? 0
  };
}
