import { z } from "zod";
import { MoneyInputSchema } from "./catalog.js";
import { ObjectIdSchema, PageQuerySchema, ReasonSchema } from "./common.js";

export const PURCHASE_STATUSES = ["REQUESTED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  REQUESTED: "Solicitada",
  PARTIALLY_RECEIVED: "Recibida en parte",
  RECEIVED: "Recibida",
  CANCELLED: "Cancelada"
};

/**
 * Una línea es para un pedido (encargo de un cliente, con adelanto verificado — RN-02) o para
 * reponer stock (sin pedido).
 */
const PurchaseLineInputSchema = z.object({
  productId: ObjectIdSchema,
  quantity: z.number().int("Usa unidades enteras").min(1).max(1000),
  unitCost: MoneyInputSchema,
  orderId: ObjectIdSchema.optional(),
  orderItemId: ObjectIdSchema.optional()
}).strict().refine((line) => Boolean(line.orderId) === Boolean(line.orderItemId), {
  message: "Una línea de pedido necesita el pedido y su línea"
});

export const CreatePurchaseSchema = z.object({
  supplierId: ObjectIdSchema,
  lines: z.array(PurchaseLineInputSchema).min(1, "Agrega al menos una línea").max(50),
  /** Días estimados hasta recibir; vacío = el del proveedor o el de Configuración (7). */
  leadTimeDays: z.number().int().min(1).max(120).optional(),
  proofFileIds: z.array(ObjectIdSchema).max(5).optional(),
  notes: z.string().trim().max(1000).optional()
}).strict().superRefine((value, context) => {
  const seen = new Set<string>();
  for (const [index, line] of value.lines.entries()) {
    if (!line.orderItemId) continue;
    if (seen.has(line.orderItemId)) context.addIssue({ code: "custom", path: ["lines", index], message: "La misma línea de pedido aparece dos veces" });
    seen.add(line.orderItemId);
  }
});

/** La fecha estimada es una estimación comercial (RN-06): se puede mover, con motivo. */
export const UpdatePurchaseEtaSchema = z.object({
  estimatedArrivalAt: z.iso.date("Fecha inválida"),
  reason: ReasonSchema
}).strict();

/** Recepción confirmada por una persona (RN-09): qué llegó de cada línea. */
export const ReceivePurchaseSchema = z.object({
  lines: z.array(z.object({ lineId: ObjectIdSchema, quantity: z.number().int().min(1).max(1000) }).strict()).min(1).max(50),
  receivedAt: z.iso.date("Fecha inválida").optional(),
  notes: z.string().trim().max(300).optional()
}).strict();

export const CancelPurchaseSchema = z.object({ reason: ReasonSchema }).strict();

export const AttachPurchaseProofSchema = z.object({ proofFileIds: z.array(ObjectIdSchema).min(1).max(5) }).strict();

export const ListPurchasesQuerySchema = PageQuerySchema.extend({
  status: z.enum(PURCHASE_STATUSES).optional(),
  supplierId: ObjectIdSchema.optional(),
  orderId: ObjectIdSchema.optional()
});

export interface PurchaseLineView {
  id: string;
  productId: string;
  code: string;
  name: string;
  quantity: number;
  receivedQuantity: number;
  unitCostCents: string;
  lineTotalCents: string;
  order: { id: string; code: string; customerName: string; itemId: string } | null;
}

export interface PurchaseView {
  id: string;
  code: string;
  status: PurchaseStatus;
  supplier: { id: string; code: string; name: string; whatsapp: string | null };
  lines: PurchaseLineView[];
  totalCostCents: string;
  requestedAt: string;
  estimatedArrivalAt: string;
  receivedAt: string | null;
  etaHistory: Array<{ from: string; to: string; reason: string; at: string; by: string | null }>;
  receipts: Array<{ at: string; by: string | null; lines: Array<{ lineId: string; quantity: number }>; notes: string }>;
  proofs: Array<{ fileId: string; url: string }>;
  notes: string;
  cancellation: { reason: string; at: string; by: string | null } | null;
  supplierPayments: import("./finance.js").SupplierPaymentView[];
  supplierPaidCents: string;
  createdAt: string;
}

/** Encargos de clientes listos para pedir al proveedor (adelanto verificado, aún sin adquisición). */
export interface PendingProcurementView {
  orderId: string;
  orderCode: string;
  customerName: string;
  itemId: string;
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  referenceCostCents: string | null;
  depositVerifiedAt: string;
}
