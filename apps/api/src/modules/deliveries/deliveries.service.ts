import { formatLempiras, normalizePhone, type DeliveryStatus, type DeliveryView, type Page } from "@goat2caps/shared";
import { Types, type ClientSession } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { conflict, notFound } from "../../errors/app-error.js";
import { DeliveryModel, OrderModel, type DeliveryRecord, type OrderRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { applyMovement } from "../inventory/inventory.service.js";
import { updateShipping } from "../orders/orders.service.js";
import { refreshOrderStatus } from "../orders/order-status.js";
import { userNames } from "../users/names.js";

type DeliveryDoc = DeliveryRecord & { _id: Types.ObjectId };
type OrderDoc = InstanceType<typeof OrderModel>;
const ACTIVE: DeliveryStatus[] = ["SCHEDULED", "IN_TRANSIT", "FAILED"];

/** RN-03: ninguna entrega avanza con saldo pendiente (calculado solo con abonos verificados). */
function assertPaidInFull(order: OrderRecord): void {
  if (order.balanceDueCents > 0n) {
    throw conflict("BALANCE_PENDING", `El pedido ${order.code} tiene saldo pendiente de ${formatLempiras(order.balanceDueCents)}; verifica el pago antes de continuar`, {
      balanceDueCents: order.balanceDueCents.toString()
    });
  }
}

function setOrderStatus(order: OrderDoc, to: OrderRecord["status"], by: Types.ObjectId | null): void {
  if (order.status === to) return;
  order.statusHistory.push({ from: order.status, to, at: new Date(), by });
  order.status = to;
}

export type CreateDeliveryInput =
  | { type: "LOCAL"; recipientName: string; recipientPhone: string; address?: string | undefined; meetingPoint?: string | undefined; scheduledAt?: string | undefined; notes?: string | undefined }
  | { type: "NATIONAL"; recipientName: string; recipientPhone: string; department: string; municipality: string; address: string; carrier: string; trackingNumber?: string | undefined; shippingCost?: bigint | null | undefined; notes?: string | undefined };

/**
 * Programar la entrega. Solo con el pedido pagado por completo («antes de coordinar su entrega o
 * envío»). Un costo de envío nacional distinto al del pedido actualiza el pedido (D-06) y, si deja
 * saldo, la entrega no se programa hasta cobrarlo.
 */
export async function createDelivery(orderId: string, input: CreateDeliveryInput, actor: Actor): Promise<DeliveryView> {
  // El nuevo costo de envío se guarda primero (y queda auditado) aunque luego falte cobrarlo.
  if (input.type === "NATIONAL" && input.shippingCost !== undefined && input.shippingCost !== null) {
    const current = await OrderModel.findById(orderId).select("shippingCents").lean();
    if (!current) throw notFound("El pedido no existe");
    if (current.shippingCents !== input.shippingCost) await updateShipping(orderId, input.shippingCost, actor);
  }
  const deliveryId = await inTransaction(async (session) => {
    const order = await OrderModel.findById(orderId).session(session);
    if (!order) throw notFound("El pedido no existe");
    if (await DeliveryModel.exists({ orderId: order._id, status: { $in: ACTIVE } }).session(session)) {
      throw conflict("DELIVERY_EXISTS", "El pedido ya tiene una entrega activa");
    }
    if (order.status !== "READY_FOR_DELIVERY") {
      assertPaidInFull(order);
      throw conflict("ORDER_NOT_READY", "El pedido todavía no está listo para entregar (falta mercadería o pagos por verificar)");
    }
    const now = new Date();
    const [delivery] = await DeliveryModel.create([{
      code: await nextCode("ENT", { yearly: true, session }),
      orderId: order._id,
      type: input.type,
      status: "SCHEDULED",
      recipientName: input.recipientName,
      recipientPhone: normalizePhone(input.recipientPhone),
      address: input.address ?? "",
      meetingPoint: input.type === "LOCAL" ? input.meetingPoint ?? "" : "",
      department: input.type === "NATIONAL" ? input.department : null,
      municipality: input.type === "NATIONAL" ? input.municipality : "",
      carrier: input.type === "NATIONAL" ? input.carrier : "",
      trackingNumber: input.type === "NATIONAL" ? input.trackingNumber ?? "" : "",
      shippingCostCents: input.type === "NATIONAL" ? order.shippingCents : 0n,
      scheduledAt: input.type === "LOCAL" && input.scheduledAt ? new Date(input.scheduledAt) : null,
      notes: input.notes ?? "",
      history: [{ to: "SCHEDULED", at: now, by: actor.userId, reason: null }],
      createdBy: actor.userId
    }], { session });
    await writeAudit(actor, { action: "delivery.scheduled", entity: "delivery", entityId: delivery!._id, after: { code: delivery!.code, order: order.code, type: input.type } }, session);
    return delivery!._id;
  });
  return getDelivery(deliveryId.toString());
}

async function loadPair(id: string, session: ClientSession) {
  const delivery = await DeliveryModel.findById(id).session(session);
  if (!delivery) throw notFound("La entrega no existe");
  const order = await OrderModel.findById(delivery.orderId).session(session);
  if (!order) throw notFound("El pedido no existe");
  return { delivery, order };
}

function transition(delivery: InstanceType<typeof DeliveryModel>, from: DeliveryStatus[], to: DeliveryStatus, actor: Actor, reason: string | null = null) {
  if (!from.includes(delivery.status)) throw conflict("INVALID_DELIVERY_TRANSITION", "La entrega no está en un estado que permita esta acción");
  delivery.history.push({ to, at: new Date(), by: actor.userId, reason });
  delivery.status = to;
}

/** Despachar (sale con el cliente o con la transportista). Exige saldo cero (RN-03). */
export async function dispatchDelivery(id: string, input: { trackingNumber?: string | undefined }, actor: Actor): Promise<DeliveryView> {
  await inTransaction(async (session) => {
    const { delivery, order } = await loadPair(id, session);
    assertPaidInFull(order);
    transition(delivery, ["SCHEDULED", "FAILED"], "IN_TRANSIT", actor);
    delivery.dispatchedAt = new Date();
    if (input.trackingNumber) delivery.trackingNumber = input.trackingNumber;
    await delivery.save({ session });
    setOrderStatus(order, "IN_DELIVERY", actor.userId);
    await order.save({ session });
    await writeAudit(actor, { action: "delivery.dispatched", entity: "delivery", entityId: delivery._id, after: { order: order.code, trackingNumber: delivery.trackingNumber } }, session);
  });
  return getDelivery(id);
}

/**
 * Cerrar la entrega: el cliente recibió. Vuelve a exigir saldo cero (RN-03), saca del inventario las
 * unidades apartadas del pedido y lo marca entregado.
 */
export async function completeDelivery(id: string, actor: Actor): Promise<DeliveryView> {
  await inTransaction(async (session) => {
    const { delivery, order } = await loadPair(id, session);
    assertPaidInFull(order);
    transition(delivery, ["IN_TRANSIT"], "DELIVERED", actor);
    delivery.deliveredAt = new Date();
    await delivery.save({ session });
    for (const item of order.items) {
      await applyMovement({
        productId: item.productId, type: "SALE_OUT", quantity: item.quantity, orderId: order._id, orderItemId: item._id,
        idempotencyKey: `order:${order._id.toString()}:${item._id.toString()}:sale-out`
      }, actor, session);
    }
    setOrderStatus(order, "DELIVERED", actor.userId);
    await order.save({ session });
    await writeAudit(actor, { action: "delivery.completed", entity: "delivery", entityId: delivery._id, after: { order: order.code, deliveredAt: delivery.deliveredAt } }, session);
  });
  return getDelivery(id);
}

/** No se pudo entregar: queda registrado el motivo y se puede volver a despachar. */
export async function failDelivery(id: string, reason: string, actor: Actor): Promise<DeliveryView> {
  await inTransaction(async (session) => {
    const { delivery, order } = await loadPair(id, session);
    transition(delivery, ["IN_TRANSIT"], "FAILED", actor, reason);
    await delivery.save({ session });
    await writeAudit(actor, { action: "delivery.failed", entity: "delivery", entityId: delivery._id, reason, after: { order: order.code } }, session);
  });
  return getDelivery(id);
}

/** Cancelar la entrega (no el pedido): el pedido vuelve a «listo para entregar». */
export async function cancelDelivery(id: string, reason: string, actor: Actor): Promise<DeliveryView> {
  await inTransaction(async (session) => {
    const { delivery, order } = await loadPair(id, session);
    transition(delivery, ["SCHEDULED", "IN_TRANSIT", "FAILED"], "CANCELLED", actor, reason);
    await delivery.save({ session });
    if (order.status === "IN_DELIVERY") {
      setOrderStatus(order, "READY_FOR_DELIVERY", actor.userId);
      refreshOrderStatus(order, actor.userId);
      await order.save({ session });
    }
    await writeAudit(actor, { action: "delivery.cancelled", entity: "delivery", entityId: delivery._id, reason, after: { order: order.code } }, session);
  });
  return getDelivery(id);
}

export async function toDeliveryViews(deliveries: DeliveryDoc[]): Promise<DeliveryView[]> {
  const orders = await OrderModel.find({ _id: { $in: deliveries.map((delivery) => delivery.orderId) } }).select("code").lean();
  const codeById = new Map(orders.map((order) => [order._id.toString(), order.code]));
  const names = await userNames(deliveries.flatMap((delivery) => delivery.history.map((entry) => entry.by)));
  return deliveries.map((delivery) => ({
    id: delivery._id.toString(),
    code: delivery.code,
    orderId: delivery.orderId.toString(),
    orderCode: codeById.get(delivery.orderId.toString()) ?? "",
    type: delivery.type,
    status: delivery.status,
    recipientName: delivery.recipientName,
    recipientPhone: delivery.recipientPhone,
    address: delivery.address,
    meetingPoint: delivery.meetingPoint,
    department: delivery.department,
    municipality: delivery.municipality,
    carrier: delivery.carrier,
    trackingNumber: delivery.trackingNumber,
    shippingCostCents: delivery.shippingCostCents.toString(),
    scheduledAt: delivery.scheduledAt?.toISOString() ?? null,
    dispatchedAt: delivery.dispatchedAt?.toISOString() ?? null,
    deliveredAt: delivery.deliveredAt?.toISOString() ?? null,
    notes: delivery.notes,
    history: delivery.history.map((entry) => ({ to: entry.to, at: entry.at.toISOString(), by: entry.by ? names.get(entry.by.toString()) ?? null : null, reason: entry.reason })),
    createdAt: delivery.createdAt.toISOString()
  }));
}

export async function getDelivery(id: string): Promise<DeliveryView> {
  const delivery = await DeliveryModel.findById(id).lean();
  if (!delivery) throw notFound("La entrega no existe");
  return (await toDeliveryViews([delivery]))[0]!;
}

export async function listDeliveries(query: { page: number; limit: number; status?: DeliveryStatus | undefined; type?: "LOCAL" | "NATIONAL" | undefined }): Promise<Page<DeliveryView>> {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.type) filter.type = query.type;
  const [deliveries, total] = await Promise.all([
    DeliveryModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    DeliveryModel.countDocuments(filter)
  ]);
  return { items: await toDeliveryViews(deliveries), page: query.page, limit: query.limit, total };
}

export async function deliveriesOfOrder(orderId: Types.ObjectId): Promise<DeliveryView[]> {
  return toDeliveryViews(await DeliveryModel.find({ orderId }).sort({ createdAt: 1 }).lean());
}
