import { z } from "zod";
import { OptionalMoneyInputSchema, MoneyInputSchema } from "./catalog.js";
import { ObjectIdSchema, PageQuerySchema, ReasonSchema } from "./common.js";

export const ORDER_STATUSES = [
  "REGISTERED", "CONFIRMED", "IN_ACQUISITION", "AWAITING_BALANCE", "READY_FOR_DELIVERY", "IN_DELIVERY", "DELIVERED", "CANCELLED"
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  REGISTERED: "Esperando adelanto",
  CONFIRMED: "Confirmado",
  IN_ACQUISITION: "En adquisición",
  AWAITING_BALANCE: "Esperando saldo",
  READY_FOR_DELIVERY: "Listo para entregar",
  IN_DELIVERY: "En entrega",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado"
};

export const FULFILLMENT_TYPES = ["STOCK", "ON_DEMAND"] as const;
export type FulfillmentType = (typeof FULFILLMENT_TYPES)[number];
export const PROCUREMENT_STATUSES = ["PENDING", "REQUESTED", "RECEIVED", "CANCELLED"] as const;
export type ProcurementStatus = (typeof PROCUREMENT_STATUSES)[number];
export const ORDER_CHANNELS = ["WHATSAPP", "IN_PERSON", "INSTAGRAM", "OTHER"] as const;

const OrderItemInputSchema = z.object({
  productId: ObjectIdSchema,
  quantity: z.number().int("Usa unidades enteras").min(1).max(100),
  fulfillment: z.enum(FULFILLMENT_TYPES)
}).strict();

/** El precio sale siempre del catálogo (el cliente no lo envía). */
export const CreateOrderSchema = z.object({
  customerId: ObjectIdSchema,
  items: z.array(OrderItemInputSchema).min(1, "Agrega al menos un producto").max(30),
  shipping: OptionalMoneyInputSchema.optional(),
  channel: z.enum(ORDER_CHANNELS).optional(),
  notes: z.string().trim().max(1000).optional()
}).strict().superRefine((value, context) => {
  const seen = new Set<string>();
  for (const [index, item] of value.items.entries()) {
    const key = `${item.productId}:${item.fulfillment}`;
    if (seen.has(key)) context.addIssue({ code: "custom", path: ["items", index], message: "El mismo producto aparece dos veces con la misma modalidad; suma las cantidades" });
    seen.add(key);
  }
});

/** El costo del envío nacional se conoce a veces después: se puede fijar mientras no se haya despachado. */
export const UpdateOrderShippingSchema = z.object({ shipping: OptionalMoneyInputSchema }).strict();

export const ListOrdersQuerySchema = PageQuerySchema.extend({
  q: z.string().trim().max(80).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  customerId: ObjectIdSchema.optional()
});

// --- Pagos ---

export const PAYMENT_TYPES = ["DEPOSIT", "BALANCE"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];
export const PAYMENT_STATUSES = ["SUBMITTED", "VERIFIED", "REJECTED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
/** Métodos aceptados por ahora; la lista definitiva está pendiente (P-11). */
export const PAYMENT_METHODS = ["BANK_TRANSFER", "CASH", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  SUBMITTED: "Por verificar",
  VERIFIED: "Verificado",
  REJECTED: "Rechazado"
};
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK_TRANSFER: "Transferencia",
  CASH: "Efectivo",
  OTHER: "Otro"
};

/**
 * Registrar un abono = anotar lo que el cliente dice que pagó, con su comprobante. NO cuenta como
 * pagado hasta que alguien con permiso lo verifica (RN-05).
 */
export const RegisterPaymentSchema = z.object({
  amount: MoneyInputSchema,
  method: z.enum(PAYMENT_METHODS),
  paidAt: z.iso.date("Fecha inválida"),
  bankName: z.string().trim().max(60).optional(),
  bankReference: z.string().trim().max(60).optional(),
  proofFileIds: z.array(ObjectIdSchema).max(5).optional(),
  notes: z.string().trim().max(300).optional()
}).strict().superRefine((value, context) => {
  if (value.method === "BANK_TRANSFER") {
    if (!value.bankReference) context.addIssue({ code: "custom", path: ["bankReference"], message: "Escribe la referencia de la transferencia" });
    if (!value.proofFileIds?.length) context.addIssue({ code: "custom", path: ["proofFileIds"], message: "Adjunta el comprobante de la transferencia" });
  }
});

export const RejectPaymentSchema = z.object({ reason: ReasonSchema }).strict();

export const ListPaymentsQuerySchema = PageQuerySchema.extend({
  status: z.enum(PAYMENT_STATUSES).optional(),
  orderId: ObjectIdSchema.optional()
});

export interface PaymentView {
  id: string;
  code: string;
  orderId: string;
  orderCode: string;
  customerName: string;
  type: PaymentType;
  method: PaymentMethod;
  amountCents: string;
  paidAt: string;
  bankName: string | null;
  bankReference: string | null;
  proofs: Array<{ fileId: string; url: string }>;
  notes: string;
  status: PaymentStatus;
  registeredBy: { id: string; name: string } | null;
  registeredAt: string;
  verifiedBy: { id: string; name: string } | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
}

export interface OrderItemView {
  id: string;
  productId: string;
  code: string;
  name: string;
  brandName: string;
  fulfillment: FulfillmentType;
  quantity: number;
  unitPriceCents: string;
  lineTotalCents: string;
  stockReserved: boolean;
  procurementStatus: ProcurementStatus | null;
  purchaseId: string | null;
  estimatedArrivalAt: string | null;
  receivedAt: string | null;
}

export interface OrderView {
  id: string;
  code: string;
  status: OrderStatus;
  channel: (typeof ORDER_CHANNELS)[number];
  customer: { id: string; code: string; name: string; phone: string; whatsapp: string | null };
  items: OrderItemView[];
  subtotalCents: string;
  shippingCents: string;
  totalCents: string;
  depositRequiredCents: string;
  paidVerifiedCents: string;
  pendingVerificationCents: string;
  balanceDueCents: string;
  depositVerifiedAt: string | null;
  fullyPaidAt: string | null;
  notes: string;
  payments: PaymentView[];
  cancellation: import("./deliveries.js").CancellationView | null;
  deliveries: import("./deliveries.js").DeliveryView[];
  statusHistory: Array<{ from: OrderStatus | null; to: OrderStatus; at: string; by: string | null }>;
  createdAt: string;
  updatedAt: string;
}

export interface OrderSummaryView {
  id: string;
  code: string;
  status: OrderStatus;
  customerName: string;
  itemCount: number;
  hasOnDemand: boolean;
  totalCents: string;
  balanceDueCents: string;
  pendingVerificationCents: string;
  createdAt: string;
}

