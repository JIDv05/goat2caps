import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus, type PaymentStatus } from "@goat2caps/shared";
import { Badge } from "../../../components/ui/Feedback.js";

const ORDER_TONES: Record<OrderStatus, "neutral" | "accent" | "success" | "warning"> = {
  REGISTERED: "warning",
  CONFIRMED: "neutral",
  IN_ACQUISITION: "neutral",
  AWAITING_BALANCE: "warning",
  READY_FOR_DELIVERY: "success",
  IN_DELIVERY: "neutral",
  DELIVERED: "success",
  CANCELLED: "accent"
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={status === "VERIFIED" ? "success" : status === "REJECTED" ? "accent" : "warning"}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}
