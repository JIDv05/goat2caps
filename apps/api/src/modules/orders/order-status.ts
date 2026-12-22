import type { OrderStatus } from "@goat2caps/shared";
import type { Types } from "mongoose";
import type { OrderRecord } from "../../models/index.js";

/** Estados que fijan otros módulos (entregas, cancelación) y que los pagos no cambian. */
const TERMINAL_OR_EXTERNAL: ReadonlySet<OrderStatus> = new Set(["IN_DELIVERY", "DELIVERED", "CANCELLED"]);

/**
 * Estado del pedido derivado de sus pagos verificados y de la disponibilidad de sus líneas
 * (docs/03 §4, D-03):
 *  - sin adelanto verificado → REGISTERED;
 *  - con adelanto, falta mercadería → CONFIRMED (o IN_ACQUISITION si ya se pidió al proveedor);
 *  - todo disponible, falta saldo → AWAITING_BALANCE;
 *  - todo disponible y pagado → READY_FOR_DELIVERY.
 */
export function deriveOrderStatus(order: Pick<OrderRecord, "status" | "items" | "paidVerifiedCents" | "depositRequiredCents" | "balanceDueCents">): OrderStatus {
  if (TERMINAL_OR_EXTERNAL.has(order.status)) return order.status;
  if (order.paidVerifiedCents < order.depositRequiredCents) return "REGISTERED";
  const available = order.items.every((item) => item.fulfillment === "STOCK" ? item.stockReserved : item.procurementStatus === "RECEIVED");
  if (!available) {
    return order.items.some((item) => item.fulfillment === "ON_DEMAND" && item.procurementStatus === "REQUESTED") ? "IN_ACQUISITION" : "CONFIRMED";
  }
  return order.balanceDueCents > 0n ? "AWAITING_BALANCE" : "READY_FOR_DELIVERY";
}

/** Aplica el estado derivado y deja constancia del cambio en el historial del pedido. */
export function refreshOrderStatus(order: OrderRecord, by: Types.ObjectId | null, now = new Date()): boolean {
  const next = deriveOrderStatus(order);
  if (next === order.status) return false;
  order.statusHistory.push({ from: order.status, to: next, at: now, by });
  order.status = next;
  return true;
}
