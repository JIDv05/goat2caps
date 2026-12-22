import { z } from "zod";
import { HONDURAS_DEPARTMENTS } from "../honduras.js";
import { phoneProblem } from "../phone.js";
import { OptionalMoneyInputSchema } from "./catalog.js";
import { ObjectIdSchema, PageQuerySchema, ReasonSchema } from "./common.js";
import { PAYMENT_METHODS } from "./orders.js";

export const DELIVERY_TYPES = ["LOCAL", "NATIONAL"] as const;
export type DeliveryType = (typeof DELIVERY_TYPES)[number];
export const DELIVERY_STATUSES = ["SCHEDULED", "IN_TRANSIT", "DELIVERED", "FAILED", "CANCELLED"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  SCHEDULED: "Programada",
  IN_TRANSIT: "En camino",
  DELIVERED: "Entregada",
  FAILED: "No se pudo entregar",
  CANCELLED: "Cancelada"
};

const PhoneSchema = z.string().trim().superRefine((value, context) => {
  const problem = phoneProblem(value);
  if (problem) context.addIssue({ code: "custom", message: problem });
});
const Text = (max: number) => z.string().trim().max(max);

/** Local: punto de encuentro o dirección en la ciudad. Nacional: empresa de transporte y guía. */
export const CreateDeliverySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("LOCAL"),
    recipientName: z.string().trim().min(2).max(100),
    recipientPhone: PhoneSchema,
    address: Text(300).optional(),
    meetingPoint: Text(300).optional(),
    scheduledAt: z.iso.datetime({ offset: true, local: true }).optional(),
    notes: Text(300).optional()
  }).strict().refine((value) => Boolean(value.address || value.meetingPoint), { message: "Indica la dirección o el punto de encuentro", path: ["meetingPoint"] }),
  z.object({
    type: z.literal("NATIONAL"),
    recipientName: z.string().trim().min(2).max(100),
    recipientPhone: PhoneSchema,
    department: z.enum(HONDURAS_DEPARTMENTS),
    municipality: z.string().trim().min(2).max(80),
    address: z.string().trim().min(5, "Escribe la dirección").max(300),
    carrier: z.string().trim().min(2, "Escribe la empresa de transporte").max(80),
    trackingNumber: Text(80).optional(),
    /** Costo del envío nacional; se cobra al cliente con el saldo (D-06). Vacío = el ya registrado en el pedido. */
    shippingCost: OptionalMoneyInputSchema.optional(),
    notes: Text(300).optional()
  }).strict()
]);

export const DispatchDeliverySchema = z.object({ trackingNumber: Text(80).optional() }).strict();
export const FailDeliverySchema = z.object({ reason: ReasonSchema }).strict();
export const CancelDeliverySchema = z.object({ reason: ReasonSchema }).strict();

export const ListDeliveriesQuerySchema = PageQuerySchema.extend({
  status: z.enum(DELIVERY_STATUSES).optional(),
  type: z.enum(DELIVERY_TYPES).optional()
});

export interface DeliveryView {
  id: string;
  code: string;
  orderId: string;
  orderCode: string;
  type: DeliveryType;
  status: DeliveryStatus;
  recipientName: string;
  recipientPhone: string;
  address: string;
  meetingPoint: string;
  department: string | null;
  municipality: string;
  carrier: string;
  trackingNumber: string;
  shippingCostCents: string;
  scheduledAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  notes: string;
  history: Array<{ to: DeliveryStatus; at: string; by: string | null; reason: string | null }>;
  createdAt: string;
}

// --- Cancelación negociada (RN-08) ---

export const CancelOrderSchema = z.object({ reason: ReasonSchema }).strict();

/**
 * Lo que se acordó por WhatsApp. El sistema no calcula devoluciones: solo registra lo negociado.
 * devuelto + retenido = lo pagado y verificado.
 */
export const ResolveCancellationSchema = z.object({
  refundAmount: OptionalMoneyInputSchema,
  notes: z.string().trim().min(5, "Describe lo acordado con el cliente").max(1000),
  refund: z.object({
    method: z.enum(PAYMENT_METHODS),
    paidAt: z.iso.date(),
    bankName: Text(60).optional(),
    bankReference: Text(60).optional(),
    proofFileIds: z.array(ObjectIdSchema).max(5).optional()
  }).strict().optional()
}).strict();

export const CANCELLATION_RESOLUTIONS = ["PENDING_NEGOTIATION", "NO_PAYMENT", "FULL_REFUND", "PARTIAL_REFUND", "FULL_RETENTION"] as const;
export type CancellationResolution = (typeof CANCELLATION_RESOLUTIONS)[number];
export const CANCELLATION_RESOLUTION_LABELS: Record<CancellationResolution, string> = {
  PENDING_NEGOTIATION: "En negociación",
  NO_PAYMENT: "Sin pagos que resolver",
  FULL_REFUND: "Devolución total",
  PARTIAL_REFUND: "Devolución parcial",
  FULL_RETENTION: "Se retuvo todo"
};

export interface CancellationView {
  reason: string;
  cancelledAt: string;
  cancelledBy: string | null;
  statusAtCancellation: string;
  resolution: CancellationResolution;
  advancePaidCents: string;
  refundedCents: string;
  retainedCents: string;
  notes: string;
  refund: { method: string; paidAt: string; bankName: string | null; bankReference: string | null; proofs: Array<{ fileId: string; url: string }> } | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
}
