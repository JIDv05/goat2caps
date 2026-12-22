import { z } from "zod";
import { OptionalMoneyInputSchema } from "./catalog.js";
import { PageQuerySchema, ReasonSchema } from "./common.js";

export const INVENTORY_MOVEMENT_TYPES = [
  "ENTRY", "PURCHASE_RECEIPT", "RESERVE", "RELEASE", "SALE_OUT", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const INVENTORY_MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  ENTRY: "Entrada",
  PURCHASE_RECEIPT: "Recepción de adquisición",
  RESERVE: "Reserva para pedido",
  RELEASE: "Liberación de reserva",
  SALE_OUT: "Salida por entrega",
  ADJUSTMENT_IN: "Ajuste (suma)",
  ADJUSTMENT_OUT: "Ajuste (resta)"
};

const Quantity = z.number().int("Usa unidades enteras").min(1, "La cantidad debe ser al menos 1").max(10_000);

/** Entrada de unidades físicas (compra directa, mercadería que llega sin pedido). */
export const InventoryEntrySchema = z.object({
  quantity: Quantity,
  unitCost: OptionalMoneyInputSchema.optional(),
  note: z.string().trim().max(300).optional()
}).strict();

/** Ajuste por conteo, daño o pérdida: siempre con motivo. */
export const InventoryAdjustmentSchema = z.object({
  direction: z.enum(["IN", "OUT"]),
  quantity: Quantity,
  reason: ReasonSchema
}).strict();

export const ListInventoryQuerySchema = PageQuerySchema.extend({
  q: z.string().trim().max(80).optional(),
  stock: z.enum(["any", "available", "empty", "reserved"]).optional()
});

export interface InventoryRowView {
  productId: string;
  code: string;
  name: string;
  brandName: string;
  available: number;
  reserved: number;
  onHand: number;
  active: boolean;
  updatedAt: string;
}

export interface InventoryMovementView {
  id: string;
  type: InventoryMovementType;
  quantity: number;
  availableBefore: number;
  availableAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  unitCostCents: string | null;
  reason: string | null;
  recordedBy: { id: string; name: string } | null;
  createdAt: string;
}
