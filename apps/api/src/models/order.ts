import { Schema, type Types } from "mongoose";
import {
  CANCELLATION_RESOLUTIONS, type CancellationResolution,
  FULFILLMENT_TYPES, ORDER_CHANNELS, ORDER_STATUSES, PROCUREMENT_STATUSES,
  type FulfillmentType, type OrderStatus, type ProcurementStatus
} from "@goat2caps/shared";
import { defineModel } from "./model.js";

/** Línea del pedido (embebida): guarda una foto del producto y del precio del momento. */
export interface OrderItemRecord {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  variantId: Types.ObjectId | null;
  productSnapshot: { code: string; name: string; brandName: string };
  fulfillment: FulfillmentType;
  quantity: number;
  unitPriceCents: bigint;
  unitCostCents: bigint | null;
  lineTotalCents: bigint;
  /** Línea de stock: unidades apartadas en inventario para este pedido. */
  stockReserved: boolean;
  /** Línea por encargo: avance de la adquisición al proveedor. */
  procurementStatus: ProcurementStatus | null;
  purchaseId: Types.ObjectId | null;
  /** Fecha estimada de llegada del encargo (copiada de la adquisición). */
  estimatedArrivalAt: Date | null;
  receivedAt: Date | null;
}

export interface OrderCancellationRecord {
  reason: string;
  cancelledAt: Date;
  cancelledBy: Types.ObjectId | null;
  statusAtCancellation: OrderStatus;
  resolution: CancellationResolution;
  advancePaidCents: bigint;
  refundedCents: bigint;
  retainedCents: bigint;
  notes: string;
  refund: {
    method: string; paidAt: Date; bankName: string | null; bankReference: string | null;
    proofFileIds: Types.ObjectId[]; financialMovementId: Types.ObjectId | null;
  } | null;
  resolvedAt: Date | null;
  resolvedBy: Types.ObjectId | null;
}

export interface OrderRecord {
  code: string;
  customerId: Types.ObjectId;
  customerSnapshot: { code: string; name: string; phone: string; whatsapp: string | null };
  channel: (typeof ORDER_CHANNELS)[number];
  status: OrderStatus;
  items: OrderItemRecord[];
  subtotalCents: bigint;
  shippingCents: bigint;
  totalCents: bigint;
  depositRequiredCents: bigint;
  /** Suma de abonos VERIFICADOS (lo único que cuenta como pagado). */
  paidVerifiedCents: bigint;
  /** Suma de abonos registrados sin verificar (informativo). */
  pendingVerificationCents: bigint;
  balanceDueCents: bigint;
  depositVerifiedAt: Date | null;
  fullyPaidAt: Date | null;
  notes: string;
  statusHistory: Array<{ from: OrderStatus | null; to: OrderStatus; at: Date; by: Types.ObjectId | null }>;
  /** Cancelación negociada (RN-08): el ingreso original sigue en el libro; la devolución es un movimiento aparte. */
  cancellation: OrderCancellationRecord | null;
  idempotencyKey: string;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const cents = (min: bigint) => ({
  type: Schema.Types.BigInt,
  required: true,
  validate: { validator: (value: bigint) => value >= min, message: "Importe fuera de rango" }
});

const orderItemSchema = new Schema<OrderItemRecord>({
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  variantId: { type: Schema.Types.ObjectId, default: null },
  productSnapshot: {
    type: new Schema({ code: String, name: String, brandName: String }, { _id: false, strict: "throw" }),
    required: true
  },
  fulfillment: { type: String, enum: FULFILLMENT_TYPES, required: true },
  quantity: { type: Number, required: true, min: 1 },
  unitPriceCents: cents(1n),
  unitCostCents: { type: Schema.Types.BigInt, default: null },
  lineTotalCents: cents(1n),
  stockReserved: { type: Boolean, required: true, default: false },
  procurementStatus: { type: String, enum: [...PROCUREMENT_STATUSES, null], default: null },
  purchaseId: { type: Schema.Types.ObjectId, ref: "Purchase", default: null },
  estimatedArrivalAt: { type: Date, default: null },
  receivedAt: { type: Date, default: null }
}, { strict: "throw" });

const orderSchema = new Schema<OrderRecord>({
  code: { type: String, required: true, immutable: true, match: /^PED-\d{4}-\d{6,}$/ },
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  customerSnapshot: {
    type: new Schema({ code: String, name: String, phone: String, whatsapp: { type: String, default: null } }, { _id: false, strict: "throw" }),
    required: true
  },
  channel: { type: String, enum: ORDER_CHANNELS, required: true, default: "WHATSAPP" },
  status: { type: String, enum: ORDER_STATUSES, required: true },
  items: { type: [orderItemSchema], validate: { validator: (value: unknown[]) => value.length >= 1, message: "Sin productos" } },
  subtotalCents: cents(1n),
  shippingCents: cents(0n),
  totalCents: cents(1n),
  depositRequiredCents: cents(0n),
  paidVerifiedCents: cents(0n),
  pendingVerificationCents: cents(0n),
  balanceDueCents: cents(0n),
  depositVerifiedAt: { type: Date, default: null },
  fullyPaidAt: { type: Date, default: null },
  notes: { type: String, default: "", maxlength: 1000 },
  statusHistory: {
    type: [new Schema({
      from: { type: String, enum: [...ORDER_STATUSES, null], default: null },
      to: { type: String, enum: ORDER_STATUSES, required: true },
      at: { type: Date, required: true },
      by: { type: Schema.Types.ObjectId, ref: "User", default: null }
    }, { _id: false, strict: "throw" })],
    default: []
  },
  cancellation: {
    type: new Schema({
      reason: { type: String, required: true, maxlength: 300 },
      cancelledAt: { type: Date, required: true },
      cancelledBy: { type: Schema.Types.ObjectId, default: null },
      statusAtCancellation: { type: String, enum: ORDER_STATUSES, required: true },
      resolution: { type: String, enum: CANCELLATION_RESOLUTIONS, required: true },
      advancePaidCents: { type: Schema.Types.BigInt, required: true },
      refundedCents: { type: Schema.Types.BigInt, required: true },
      retainedCents: { type: Schema.Types.BigInt, required: true },
      notes: { type: String, default: "", maxlength: 1000 },
      refund: {
        type: new Schema({
          method: String, paidAt: Date, bankName: { type: String, default: null }, bankReference: { type: String, default: null },
          proofFileIds: [{ type: Schema.Types.ObjectId }], financialMovementId: { type: Schema.Types.ObjectId, default: null }
        }, { _id: false, strict: "throw" }),
        default: null
      },
      resolvedAt: { type: Date, default: null },
      resolvedBy: { type: Schema.Types.ObjectId, default: null }
    }, { _id: false, strict: "throw" }),
    default: null
  },
  idempotencyKey: { type: String, required: true, maxlength: 140 },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "orders", strict: "throw", optimisticConcurrency: true });
orderSchema.index({ code: 1 }, { unique: true });
orderSchema.index({ idempotencyKey: 1 }, { unique: true });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ "items.productId": 1, createdAt: -1 });
orderSchema.index({ balanceDueCents: 1, status: 1 });
orderSchema.index({ "items.procurementStatus": 1, depositVerifiedAt: 1 });

export const OrderModel = defineModel<OrderRecord>("Order", orderSchema);
