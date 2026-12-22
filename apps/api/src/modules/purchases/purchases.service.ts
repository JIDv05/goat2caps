import type { Page, PendingProcurementView, PurchaseStatus, PurchaseView } from "@goat2caps/shared";
import { Types, type ClientSession } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { AppError, conflict, notFound } from "../../errors/app-error.js";
import { OrderModel, ProductModel, PurchaseModel, SettingModel, SupplierModel, type PurchaseRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { assertFilesOfKind } from "../files/files.service.js";
import { applyMovement, clientIdempotencyKey } from "../inventory/inventory.service.js";
import { refreshOrderStatus } from "../orders/order-status.js";
import { userNames } from "../users/names.js";

type PurchaseDoc = PurchaseRecord & { _id: Types.ObjectId };
const DAY_MS = 86_400_000;
/** Fecha de un día en Honduras (UTC-6, sin horario de verano), a mediodía para evitar saltos de día. */
const hondurasDate = (isoDate: string) => new Date(`${isoDate}T12:00:00-06:00`);

export interface CreatePurchaseInput {
  supplierId: string;
  lines: Array<{ productId: string; quantity: number; unitCost: bigint; orderId?: string | undefined; orderItemId?: string | undefined }>;
  leadTimeDays?: number | undefined;
  proofFileIds?: string[] | undefined;
  notes?: string | undefined;
}

/**
 * Solicita mercadería a un proveedor. Una línea de pedido solo se acepta si ese pedido tiene el
 * adelanto VERIFICADO (RN-02), la línea es por encargo, coincide en producto y cantidad y no está
 * ya en otra adquisición. El pedido pasa a «En adquisición» en la misma transacción.
 */
export async function createPurchase(input: CreatePurchaseInput, clientKey: string, actor: Actor): Promise<PurchaseView> {
  const idempotencyKey = clientIdempotencyKey(actor, clientKey);
  const existing = await PurchaseModel.findOne({ idempotencyKey }).select("_id").lean();
  if (existing) return getPurchase(existing._id.toString());
  if (input.proofFileIds?.length) await assertFilesOfKind(input.proofFileIds, "PURCHASE_PROOF");

  const purchaseId = await inTransaction(async (session) => {
    const supplier = await SupplierModel.findById(input.supplierId).session(session).lean();
    if (!supplier || !supplier.active) throw new AppError(400, "INVALID_SUPPLIER", "El proveedor no existe o está inactivo");
    const products = await ProductModel.find({ _id: { $in: input.lines.map((line) => line.productId) } }).session(session).lean();
    const productById = new Map(products.map((product) => [product._id.toString(), product]));

    const requestedAt = new Date();
    const settings = await SettingModel.findOne().sort({ version: -1 }).session(session).lean();
    const leadTimeDays = input.leadTimeDays ?? supplier.defaultLeadTimeDays ?? settings?.defaultLeadTimeDays ?? 7;
    const estimatedArrivalAt = new Date(requestedAt.getTime() + leadTimeDays * DAY_MS);

    const purchase = new PurchaseModel({
      code: await nextCode("ADQ", { yearly: true, session }),
      supplierId: supplier._id,
      supplierSnapshot: { code: supplier.code, name: supplier.tradeName, whatsapp: supplier.whatsapp },
      status: "REQUESTED",
      lines: [],
      totalCostCents: 1n,
      requestedAt,
      estimatedArrivalAt,
      proofFileIds: (input.proofFileIds ?? []).map((id) => new Types.ObjectId(id)),
      notes: input.notes ?? "",
      idempotencyKey,
      createdBy: actor.userId
    });

    const touchedOrders = new Map<string, InstanceType<typeof OrderModel>>();
    for (const line of input.lines) {
      const product = productById.get(line.productId);
      if (!product) throw new AppError(400, "INVALID_PRODUCT", "Algún producto no existe");
      const lineId = new Types.ObjectId();
      if (line.orderId && line.orderItemId) {
        const order = touchedOrders.get(line.orderId) ?? await OrderModel.findById(line.orderId).session(session);
        if (!order) throw new AppError(400, "INVALID_ORDER", "Algún pedido no existe");
        touchedOrders.set(line.orderId, order);
        if (order.status === "CANCELLED") throw conflict("ORDER_CANCELLED", `El pedido ${order.code} está cancelado`);
        if (!order.depositVerifiedAt) {
          throw conflict("DEPOSIT_NOT_VERIFIED", `El pedido ${order.code} no tiene el adelanto verificado: no se puede pedir al proveedor todavía`, { orderId: line.orderId });
        }
        const item = order.items.find((candidate) => candidate._id.equals(line.orderItemId!));
        if (!item || item.fulfillment !== "ON_DEMAND") throw new AppError(400, "INVALID_ORDER_ITEM", `La línea no es un encargo del pedido ${order.code}`);
        if (item.procurementStatus !== "PENDING") throw conflict("ORDER_ITEM_ALREADY_REQUESTED", `«${item.productSnapshot.name}» del pedido ${order.code} ya está en otra adquisición`);
        if (!item.productId.equals(product._id) || item.quantity !== line.quantity) {
          throw new AppError(400, "ORDER_ITEM_MISMATCH", `La línea debe ser ${item.quantity} × «${item.productSnapshot.name}», como en el pedido ${order.code}`);
        }
        item.procurementStatus = "REQUESTED";
        item.purchaseId = purchase._id;
        item.estimatedArrivalAt = estimatedArrivalAt;
      }
      purchase.lines.push({
        _id: lineId,
        productId: product._id,
        productSnapshot: { code: product.code, name: product.name },
        quantity: line.quantity,
        receivedQuantity: 0,
        unitCostCents: line.unitCost,
        lineTotalCents: line.unitCost * BigInt(line.quantity),
        orderId: line.orderId ? new Types.ObjectId(line.orderId) : null,
        orderItemId: line.orderItemId ? new Types.ObjectId(line.orderItemId) : null
      });
    }
    purchase.totalCostCents = purchase.lines.reduce((sum, line) => sum + line.lineTotalCents, 0n);
    await purchase.save({ session });
    for (const order of touchedOrders.values()) {
      refreshOrderStatus(order, actor.userId);
      await order.save({ session });
    }
    await writeAudit(actor, {
      action: "purchase.requested", entity: "purchase", entityId: purchase._id,
      after: {
        code: purchase.code, supplier: supplier.code, totalCostCents: purchase.totalCostCents.toString(), estimatedArrivalAt,
        lines: purchase.lines.map((line) => ({ product: line.productSnapshot.code, quantity: line.quantity, unitCostCents: line.unitCostCents.toString(), orderId: line.orderId }))
      }
    }, session);
    return purchase._id;
  });
  return getPurchase(purchaseId.toString());
}

async function loadOpen(id: string, session: ClientSession) {
  const purchase = await PurchaseModel.findById(id).session(session);
  if (!purchase) throw notFound("La adquisición no existe");
  if (purchase.status === "CANCELLED" || purchase.status === "RECEIVED") throw conflict("PURCHASE_CLOSED", "La adquisición ya está cerrada");
  return purchase;
}

/** Mover la fecha estimada (RN-06): queda el historial y se copia a los encargos pendientes. */
export async function updateEta(id: string, input: { estimatedArrivalAt: string; reason: string }, actor: Actor): Promise<PurchaseView> {
  await inTransaction(async (session) => {
    const purchase = await loadOpen(id, session);
    const to = hondurasDate(input.estimatedArrivalAt);
    purchase.etaHistory.push({ from: purchase.estimatedArrivalAt, to, reason: input.reason, at: new Date(), by: actor.userId });
    const from = purchase.estimatedArrivalAt;
    purchase.estimatedArrivalAt = to;
    await purchase.save({ session });
    await updateOrderItems(purchase, session, (item) => {
      if (item.procurementStatus === "REQUESTED") item.estimatedArrivalAt = to;
    }, actor);
    await writeAudit(actor, { action: "purchase.eta_changed", entity: "purchase", entityId: purchase._id, reason: input.reason, before: { estimatedArrivalAt: from }, after: { estimatedArrivalAt: to } }, session);
  });
  return getPurchase(id);
}

type OrderItem = InstanceType<typeof OrderModel>["items"][number];

/** Aplica un cambio a las líneas de pedido ligadas a esta adquisición y recalcula su estado. */
async function updateOrderItems(purchase: PurchaseDoc, session: ClientSession, change: (item: OrderItem, line: PurchaseRecord["lines"][number]) => void, actor: Actor) {
  const orderIds = Array.from(new Set(purchase.lines.filter((line) => line.orderId).map((line) => line.orderId!.toString())));
  for (const orderId of orderIds) {
    const order = await OrderModel.findById(orderId).session(session);
    if (!order) continue;
    for (const line of purchase.lines) {
      if (!line.orderItemId || !line.orderId?.equals(order._id)) continue;
      const item = order.items.find((candidate) => candidate._id.equals(line.orderItemId!));
      if (item) change(item, line);
    }
    refreshOrderStatus(order, actor.userId);
    await order.save({ session });
  }
}

/**
 * Recepción confirmada (RN-09). Cada unidad entra al inventario con su costo; si la línea es de un
 * pedido activo, queda apartada para ese cliente. Cuando un encargo llega completo, su pedido
 * avanza (esperando saldo / listo para entregar). Un pedido cancelado no aparta: la mercadería
 * queda disponible en stock.
 */
export async function receivePurchase(
  id: string,
  input: { lines: Array<{ lineId: string; quantity: number }>; receivedAt?: string | undefined; notes?: string | undefined },
  clientKey: string,
  actor: Actor
): Promise<PurchaseView> {
  const receiptKey = clientIdempotencyKey(actor, clientKey);
  await inTransaction(async (session) => {
    const purchase = await PurchaseModel.findById(id).session(session);
    if (!purchase) throw notFound("La adquisición no existe");
    if (purchase.receipts.some((receipt) => receipt.idempotencyKey === receiptKey)) return; // reintento
    if (purchase.status === "CANCELLED" || purchase.status === "RECEIVED") throw conflict("PURCHASE_CLOSED", "La adquisición ya está cerrada");
    const receivedAt = input.receivedAt ? hondurasDate(input.receivedAt) : new Date();

    const orders = new Map<string, InstanceType<typeof OrderModel>>();
    for (const entry of input.lines) {
      const line = purchase.lines.find((candidate) => candidate._id.equals(entry.lineId));
      if (!line) throw new AppError(400, "INVALID_LINE", "Alguna línea no pertenece a esta adquisición");
      const pending = line.quantity - line.receivedQuantity;
      if (entry.quantity > pending) throw conflict("RECEIVED_EXCEEDS_PENDING", `De «${line.productSnapshot.name}» solo faltan ${pending} unidad(es)`);
      line.receivedQuantity += entry.quantity;
      const keyBase = `purchase:${purchase._id.toString()}:${receiptKey}:${line._id.toString()}`;
      await applyMovement({
        productId: line.productId, type: "PURCHASE_RECEIPT", quantity: entry.quantity, unitCostCents: line.unitCostCents,
        purchaseId: purchase._id, orderId: line.orderId, orderItemId: line.orderItemId, idempotencyKey: `${keyBase}:in`
      }, actor, session);

      if (line.orderId && line.orderItemId) {
        const order = orders.get(line.orderId.toString()) ?? await OrderModel.findById(line.orderId).session(session);
        if (!order) continue;
        orders.set(line.orderId.toString(), order);
        if (order.status === "CANCELLED") continue;
        await applyMovement({
          productId: line.productId, type: "RESERVE", quantity: entry.quantity, purchaseId: purchase._id,
          orderId: order._id, orderItemId: line.orderItemId, idempotencyKey: `${keyBase}:reserve`
        }, actor, session);
        const item = order.items.find((candidate) => candidate._id.equals(line.orderItemId!));
        if (item && line.receivedQuantity === line.quantity) {
          item.procurementStatus = "RECEIVED";
          item.receivedAt = receivedAt;
          item.unitCostCents = line.unitCostCents; // costo real, para la ganancia estimada
        }
      }
    }
    purchase.receipts.push({
      at: receivedAt, by: actor.userId, notes: input.notes ?? "", idempotencyKey: receiptKey,
      lines: input.lines.map((entry) => ({ lineId: new Types.ObjectId(entry.lineId), quantity: entry.quantity }))
    });
    const complete = purchase.lines.every((line) => line.receivedQuantity === line.quantity);
    purchase.status = complete ? "RECEIVED" : "PARTIALLY_RECEIVED";
    if (complete) purchase.receivedAt = receivedAt;
    await purchase.save({ session });
    for (const order of orders.values()) {
      refreshOrderStatus(order, actor.userId);
      await order.save({ session });
    }
    await writeAudit(actor, {
      action: complete ? "purchase.received" : "purchase.partially_received", entity: "purchase", entityId: purchase._id,
      after: { code: purchase.code, status: purchase.status, receivedAt, lines: input.lines }
    }, session);
  });
  return getPurchase(id);
}

/** Cancelar una adquisición que aún no recibió nada: sus encargos vuelven a «por encargar». */
export async function cancelPurchase(id: string, reason: string, actor: Actor): Promise<PurchaseView> {
  await inTransaction(async (session) => {
    const purchase = await loadOpen(id, session);
    if (purchase.lines.some((line) => line.receivedQuantity > 0)) {
      throw conflict("PURCHASE_PARTIALLY_RECEIVED", "Ya se recibió parte de esta adquisición; no se puede cancelar");
    }
    purchase.status = "CANCELLED";
    purchase.cancellation = { reason, at: new Date(), by: actor.userId };
    await purchase.save({ session });
    await updateOrderItems(purchase, session, (item) => {
      if (item.procurementStatus === "REQUESTED" && item.purchaseId?.equals(purchase._id)) {
        item.procurementStatus = "PENDING";
        item.purchaseId = null;
        item.estimatedArrivalAt = null;
      }
    }, actor);
    await writeAudit(actor, { action: "purchase.cancelled", entity: "purchase", entityId: purchase._id, reason, after: { status: "CANCELLED" } }, session);
  });
  return getPurchase(id);
}

export async function attachProofs(id: string, proofFileIds: string[], actor: Actor): Promise<PurchaseView> {
  await assertFilesOfKind(proofFileIds, "PURCHASE_PROOF");
  await inTransaction(async (session) => {
    const purchase = await PurchaseModel.findById(id).session(session);
    if (!purchase) throw notFound("La adquisición no existe");
    const current = new Set(purchase.proofFileIds.map((fileId) => fileId.toString()));
    for (const fileId of proofFileIds) if (!current.has(fileId)) purchase.proofFileIds.push(new Types.ObjectId(fileId));
    await purchase.save({ session });
    await writeAudit(actor, { action: "purchase.proof_attached", entity: "purchase", entityId: purchase._id, after: { proofFileIds } }, session);
  });
  return getPurchase(id);
}

// --- Lectura ---

async function toViews(purchases: PurchaseDoc[]): Promise<PurchaseView[]> {
  const orderIds = purchases.flatMap((purchase) => purchase.lines.map((line) => line.orderId)).filter((value): value is Types.ObjectId => value !== null);
  const orders = await OrderModel.find({ _id: { $in: orderIds } }).select("code customerSnapshot").lean();
  const orderById = new Map(orders.map((order) => [order._id.toString(), order]));
  const names = await userNames(purchases.flatMap((purchase) => [
    ...purchase.etaHistory.map((entry) => entry.by), ...purchase.receipts.map((entry) => entry.by), purchase.cancellation?.by ?? null,
    ...(purchase.supplierPayments ?? []).map((payment) => payment.recordedBy)
  ]));
  const nameOf = (id: Types.ObjectId | null) => (id ? names.get(id.toString()) ?? null : null);
  return purchases.map((purchase) => ({
    id: purchase._id.toString(),
    code: purchase.code,
    status: purchase.status,
    supplier: { id: purchase.supplierId.toString(), code: purchase.supplierSnapshot.code, name: purchase.supplierSnapshot.name, whatsapp: purchase.supplierSnapshot.whatsapp },
    lines: purchase.lines.map((line) => {
      const order = line.orderId ? orderById.get(line.orderId.toString()) : undefined;
      return {
        id: line._id.toString(),
        productId: line.productId.toString(),
        code: line.productSnapshot.code,
        name: line.productSnapshot.name,
        quantity: line.quantity,
        receivedQuantity: line.receivedQuantity,
        unitCostCents: line.unitCostCents.toString(),
        lineTotalCents: line.lineTotalCents.toString(),
        order: line.orderId && line.orderItemId
          ? { id: line.orderId.toString(), code: order?.code ?? "", customerName: order?.customerSnapshot.name ?? "", itemId: line.orderItemId.toString() }
          : null
      };
    }),
    totalCostCents: purchase.totalCostCents.toString(),
    requestedAt: purchase.requestedAt.toISOString(),
    estimatedArrivalAt: purchase.estimatedArrivalAt.toISOString(),
    receivedAt: purchase.receivedAt?.toISOString() ?? null,
    etaHistory: purchase.etaHistory.map((entry) => ({ from: entry.from.toISOString(), to: entry.to.toISOString(), reason: entry.reason, at: entry.at.toISOString(), by: nameOf(entry.by) })),
    receipts: purchase.receipts.map((entry) => ({ at: entry.at.toISOString(), by: nameOf(entry.by), notes: entry.notes, lines: entry.lines.map((line) => ({ lineId: line.lineId.toString(), quantity: line.quantity })) })),
    proofs: purchase.proofFileIds.map((fileId) => ({ fileId: fileId.toString(), url: `/api/admin/purchases/proofs/${fileId.toString()}` })),
    notes: purchase.notes,
    cancellation: purchase.cancellation ? { reason: purchase.cancellation.reason, at: purchase.cancellation.at.toISOString(), by: nameOf(purchase.cancellation.by) } : null,
    supplierPayments: (purchase.supplierPayments ?? []).map((payment) => ({
      id: payment._id.toString(),
      amountCents: payment.amountCents.toString(),
      paidAt: payment.paidAt.toISOString().slice(0, 10),
      method: payment.method,
      reference: payment.reference,
      proofs: payment.proofFileIds.map((fileId) => ({ fileId: fileId.toString(), url: `/api/admin/purchases/proofs/${fileId.toString()}` })),
      status: payment.status,
      voidReason: payment.voidReason,
      recordedBy: nameOf(payment.recordedBy),
      createdAt: payment.createdAt.toISOString()
    })),
    supplierPaidCents: (purchase.supplierPayments ?? []).filter((payment) => payment.status === "ACTIVE").reduce((sum, payment) => sum + payment.amountCents, 0n).toString(),
    createdAt: purchase.createdAt.toISOString()
  }));
}

export async function getPurchase(id: string): Promise<PurchaseView> {
  const purchase = await PurchaseModel.findById(id).lean();
  if (!purchase) throw notFound("La adquisición no existe");
  return (await toViews([purchase]))[0]!;
}

export async function listPurchases(query: {
  page: number; limit: number; status?: PurchaseStatus | undefined; supplierId?: string | undefined; orderId?: string | undefined;
}): Promise<Page<PurchaseView>> {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.supplierId) filter.supplierId = new Types.ObjectId(query.supplierId);
  if (query.orderId) filter["lines.orderId"] = new Types.ObjectId(query.orderId);
  const sort = query.status === "REQUESTED" || query.status === "PARTIALLY_RECEIVED" ? { estimatedArrivalAt: 1 as const } : { createdAt: -1 as const };
  const [purchases, total] = await Promise.all([
    PurchaseModel.find(filter).sort(sort).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    PurchaseModel.countDocuments(filter)
  ]);
  return { items: await toViews(purchases), page: query.page, limit: query.limit, total };
}

/** Encargos con adelanto verificado que todavía no se pidieron al proveedor. */
export async function pendingProcurement(): Promise<PendingProcurementView[]> {
  const orders = await OrderModel.find({
    status: { $nin: ["CANCELLED", "DELIVERED"] },
    depositVerifiedAt: { $ne: null },
    items: { $elemMatch: { fulfillment: "ON_DEMAND", procurementStatus: "PENDING" } }
  }).sort({ depositVerifiedAt: 1 }).lean();
  return orders.flatMap((order) => order.items
    .filter((item) => item.fulfillment === "ON_DEMAND" && item.procurementStatus === "PENDING")
    .map((item) => ({
      orderId: order._id.toString(),
      orderCode: order.code,
      customerName: order.customerSnapshot.name,
      itemId: item._id.toString(),
      productId: item.productId.toString(),
      productCode: item.productSnapshot.code,
      productName: item.productSnapshot.name,
      quantity: item.quantity,
      referenceCostCents: item.unitCostCents?.toString() ?? null,
      depositVerifiedAt: order.depositVerifiedAt!.toISOString()
    })));
}
