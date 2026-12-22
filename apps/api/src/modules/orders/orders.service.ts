import {
  orderTotals, type FulfillmentType, type OrderStatus, type OrderSummaryView, type OrderView, type Page
} from "@goat2caps/shared";
import { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { AppError, conflict, notFound } from "../../errors/app-error.js";
import { BrandModel, CustomerModel, OrderModel, PaymentModel, ProductModel, type OrderRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { applyMovement, clientIdempotencyKey } from "../inventory/inventory.service.js";
import { toPaymentViews } from "../payments/payment-views.js";
import { escapeRegex } from "../query.js";
import { deliveriesOfOrder } from "../deliveries/deliveries.service.js";
import { userNames } from "../users/names.js";
import { cancellationView } from "./cancellation-view.js";
import { refreshOrderStatus } from "./order-status.js";

type OrderDoc = OrderRecord & { _id: Types.ObjectId };

export interface CreateOrderInput {
  customerId: string;
  items: Array<{ productId: string; quantity: number; fulfillment: FulfillmentType }>;
  shipping?: bigint | null | undefined;
  channel?: OrderRecord["channel"] | undefined;
  notes?: string | undefined;
}

/** Totales recalculados desde las líneas (nunca se confía en importes enviados por el cliente). */
function applyTotals(order: OrderRecord, shippingCents: bigint): void {
  const totals = orderTotals(order.items.map((item) => ({ unitPriceCents: item.unitPriceCents, quantity: item.quantity })), shippingCents);
  order.subtotalCents = totals.subtotalCents;
  order.shippingCents = totals.shippingCents;
  order.totalCents = totals.totalCents;
  order.depositRequiredCents = totals.depositRequiredCents;
  order.balanceDueCents = totals.totalCents - order.paidVerifiedCents;
}

function amountsSnapshot(order: OrderRecord) {
  return {
    status: order.status,
    subtotalCents: order.subtotalCents.toString(),
    shippingCents: order.shippingCents.toString(),
    totalCents: order.totalCents.toString(),
    depositRequiredCents: order.depositRequiredCents.toString(),
    paidVerifiedCents: order.paidVerifiedCents.toString(),
    balanceDueCents: order.balanceDueCents.toString()
  };
}

/**
 * Registra un pedido (paso 3 del flujo). Los precios salen del catálogo y quedan fotografiados.
 * Las líneas de stock reservan sus unidades en la misma transacción (T-25): si no alcanzan, no se
 * crea nada. Las líneas por encargo exigen que el producto acepte encargos.
 */
export async function createOrder(input: CreateOrderInput, clientKey: string, actor: Actor): Promise<OrderView> {
  const idempotencyKey = clientIdempotencyKey(actor, clientKey);
  const existing = await OrderModel.findOne({ idempotencyKey }).select("_id").lean();
  if (existing) return getOrder(existing._id.toString());

  const orderId = await inTransaction(async (session) => {
    const customer = await CustomerModel.findById(input.customerId).session(session).lean();
    if (!customer || !customer.active) throw new AppError(400, "INVALID_CUSTOMER", "El cliente no existe o está inactivo");

    const productIds = Array.from(new Set(input.items.map((item) => item.productId)));
    const products = await ProductModel.find({ _id: { $in: productIds } }).session(session).lean();
    const productById = new Map(products.map((product) => [product._id.toString(), product]));
    const brands = await BrandModel.find({ _id: { $in: products.map((product) => product.brandId) } }).session(session).select("name").lean();
    const brandById = new Map(brands.map((brand) => [brand._id.toString(), brand.name]));

    const items = input.items.map((line) => {
      const product = productById.get(line.productId);
      if (!product || !product.active) throw new AppError(400, "INVALID_PRODUCT", "Algún producto no existe o está archivado");
      if (line.fulfillment === "ON_DEMAND" && !product.onDemand.enabled) {
        throw new AppError(400, "PRODUCT_NOT_ON_DEMAND", `«${product.name}» no acepta encargos; actívalo en el producto o véndelo desde stock`, { productId: line.productId });
      }
      return {
        _id: new Types.ObjectId(),
        productId: product._id,
        variantId: null,
        productSnapshot: { code: product.code, name: product.name, brandName: brandById.get(product.brandId.toString()) ?? "" },
        fulfillment: line.fulfillment,
        quantity: line.quantity,
        unitPriceCents: product.priceCents,
        unitCostCents: product.onDemand.referenceCostCents ?? null,
        lineTotalCents: product.priceCents * BigInt(line.quantity),
        stockReserved: false,
        procurementStatus: line.fulfillment === "ON_DEMAND" ? "PENDING" as const : null,
        purchaseId: null,
        estimatedArrivalAt: null,
        receivedAt: null
      };
    });

    const code = await nextCode("PED", { yearly: true, session });
    const order = new OrderModel({
      code,
      customerId: customer._id,
      customerSnapshot: { code: customer.code, name: customer.name, phone: customer.phone, whatsapp: customer.whatsapp },
      channel: input.channel ?? "WHATSAPP",
      status: "REGISTERED",
      items,
      paidVerifiedCents: 0n,
      pendingVerificationCents: 0n,
      notes: input.notes ?? "",
      statusHistory: [{ from: null, to: "REGISTERED", at: new Date(), by: actor.userId }],
      idempotencyKey,
      createdBy: actor.userId
    });
    applyTotals(order, input.shipping ?? 0n);

    for (const item of order.items) {
      if (item.fulfillment !== "STOCK") continue;
      try {
        await applyMovement({
          productId: item.productId, type: "RESERVE", quantity: item.quantity,
          orderId: order._id, orderItemId: item._id, idempotencyKey: `order:${order._id.toString()}:${item._id.toString()}:reserve`
        }, actor, session);
      } catch (error) {
        if (error instanceof AppError && error.code === "INSUFFICIENT_STOCK") {
          throw conflict("INSUFFICIENT_STOCK", `No hay unidades suficientes de «${item.productSnapshot.name}» en stock; véndelo por encargo o ajusta la cantidad`, { productId: item.productId.toString() });
        }
        throw error;
      }
      item.stockReserved = true;
    }
    refreshOrderStatus(order, actor.userId);
    await order.save({ session });
    await writeAudit(actor, {
      action: "order.created", entity: "order", entityId: order._id,
      after: { code, customer: customer.code, items: order.items.map((item) => ({ product: item.productSnapshot.code, fulfillment: item.fulfillment, quantity: item.quantity, unitPriceCents: item.unitPriceCents.toString() })), ...amountsSnapshot(order) }
    }, session);
    return order._id;
  });
  return getOrder(orderId.toString());
}

/**
 * Cambia el envío (D-06) y recalcula importes. Lo usan el pedido y la programación de una entrega
 * nacional. El total nunca puede quedar por debajo de lo ya abonado.
 */
export function applyShipping(order: OrderRecord, shippingCents: bigint): void {
  if (["IN_DELIVERY", "DELIVERED", "CANCELLED"].includes(order.status)) {
    throw conflict("ORDER_LOCKED", "El pedido ya no admite cambios de envío");
  }
  applyTotals(order, shippingCents);
  if (order.paidVerifiedCents + order.pendingVerificationCents > order.totalCents) {
    throw conflict("TOTAL_BELOW_PAYMENTS", "El nuevo total quedaría por debajo de lo ya abonado");
  }
}

/** El costo del envío nacional (D-06) puede fijarse después de registrar, mientras no se haya despachado. */
export async function updateShipping(id: string, shipping: bigint | null, actor: Actor): Promise<OrderView> {
  await inTransaction(async (session) => {
    const order = await OrderModel.findById(id).session(session);
    if (!order) throw notFound("El pedido no existe");
    const before = amountsSnapshot(order);
    applyShipping(order, shipping ?? 0n);
    refreshOrderStatus(order, actor.userId);
    await order.save({ session });
    await writeAudit(actor, { action: "order.shipping_updated", entity: "order", entityId: order._id, before, after: amountsSnapshot(order) }, session);
  });
  return getOrder(id);
}

export async function getOrder(id: string): Promise<OrderView> {
  const order = await OrderModel.findById(id).lean();
  if (!order) throw notFound("El pedido no existe");
  const payments = await PaymentModel.find({ orderId: order._id }).sort({ createdAt: 1 }).lean();
  const names = await userNames([
    ...order.statusHistory.map((entry) => entry.by), order.cancellation?.cancelledBy ?? null, order.cancellation?.resolvedBy ?? null
  ]);
  const view = toOrderView(order, await toPaymentViews(payments, new Map([[order._id.toString(), order]])), names);
  view.deliveries = await deliveriesOfOrder(order._id);
  return view;
}

function toOrderView(order: OrderDoc, payments: OrderView["payments"], names: Map<string, string>): OrderView {
  return {
    id: order._id.toString(),
    code: order.code,
    status: order.status,
    channel: order.channel,
    customer: { id: order.customerId.toString(), ...order.customerSnapshot },
    items: order.items.map((item) => ({
      id: item._id.toString(),
      productId: item.productId.toString(),
      code: item.productSnapshot.code,
      name: item.productSnapshot.name,
      brandName: item.productSnapshot.brandName,
      fulfillment: item.fulfillment,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents.toString(),
      lineTotalCents: item.lineTotalCents.toString(),
      stockReserved: item.stockReserved,
      procurementStatus: item.procurementStatus,
      purchaseId: item.purchaseId?.toString() ?? null,
      estimatedArrivalAt: item.estimatedArrivalAt?.toISOString() ?? null,
      receivedAt: item.receivedAt?.toISOString() ?? null
    })),
    subtotalCents: order.subtotalCents.toString(),
    shippingCents: order.shippingCents.toString(),
    totalCents: order.totalCents.toString(),
    depositRequiredCents: order.depositRequiredCents.toString(),
    paidVerifiedCents: order.paidVerifiedCents.toString(),
    pendingVerificationCents: order.pendingVerificationCents.toString(),
    balanceDueCents: order.balanceDueCents.toString(),
    depositVerifiedAt: order.depositVerifiedAt?.toISOString() ?? null,
    fullyPaidAt: order.fullyPaidAt?.toISOString() ?? null,
    notes: order.notes,
    payments,
    cancellation: order.cancellation ? cancellationView(order.cancellation, names) : null,
    deliveries: [],
    statusHistory: order.statusHistory.map((entry) => ({
      from: entry.from, to: entry.to, at: entry.at.toISOString(), by: entry.by ? names.get(entry.by.toString()) ?? null : null
    })),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString()
  };
}

export async function listOrders(query: {
  page: number; limit: number; q?: string | undefined; status?: OrderStatus | undefined; customerId?: string | undefined;
}): Promise<Page<OrderSummaryView>> {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.customerId) filter.customerId = new Types.ObjectId(query.customerId);
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ code: pattern }, { "customerSnapshot.name": pattern }, { "customerSnapshot.code": pattern }];
  }
  const [orders, total] = await Promise.all([
    OrderModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    OrderModel.countDocuments(filter)
  ]);
  return {
    items: orders.map((order) => ({
      id: order._id.toString(),
      code: order.code,
      status: order.status,
      customerName: order.customerSnapshot.name,
      itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
      hasOnDemand: order.items.some((item) => item.fulfillment === "ON_DEMAND"),
      totalCents: order.totalCents.toString(),
      balanceDueCents: order.balanceDueCents.toString(),
      pendingVerificationCents: order.pendingVerificationCents.toString(),
      createdAt: order.createdAt.toISOString()
    })),
    page: query.page,
    limit: query.limit,
    total
  };
}
