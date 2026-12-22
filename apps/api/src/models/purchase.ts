import { Schema, type Types } from "mongoose";
import { PURCHASE_STATUSES, type PurchaseStatus } from "@goat2caps/shared";
import { defineModel } from "./model.js";

/** Línea de una adquisición; con `orderItemId` es el encargo de un cliente (trazabilidad RN-10). */
export interface PurchaseLineRecord {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  productSnapshot: { code: string; name: string };
  quantity: number;
  receivedQuantity: number;
  unitCostCents: bigint;
  lineTotalCents: bigint;
  orderId: Types.ObjectId | null;
  orderItemId: Types.ObjectId | null;
}

export interface PurchaseRecord {
  code: string;
  supplierId: Types.ObjectId;
  supplierSnapshot: { code: string; name: string; whatsapp: string | null };
  status: PurchaseStatus;
  lines: PurchaseLineRecord[];
  totalCostCents: bigint;
  requestedAt: Date;
  estimatedArrivalAt: Date;
  etaHistory: Array<{ from: Date; to: Date; reason: string; at: Date; by: Types.ObjectId | null }>;
  /** Cada recepción confirmada por una persona (RN-09); nunca automática. */
  receipts: Array<{ at: Date; by: Types.ObjectId | null; lines: Array<{ lineId: Types.ObjectId; quantity: number }>; notes: string; idempotencyKey: string }>;
  receivedAt: Date | null;
  proofFileIds: Types.ObjectId[];
  notes: string;
  cancellation: { reason: string; at: Date; by: Types.ObjectId | null } | null;
  /** Pagos al proveedor registrados cuando ocurren (P-09); cada uno es un egreso en el libro. */
  supplierPayments: Array<{
    _id: Types.ObjectId; amountCents: bigint; paidAt: Date; method: string; reference: string | null;
    proofFileIds: Types.ObjectId[]; status: "ACTIVE" | "VOIDED"; voidReason: string | null;
    financialMovementId: Types.ObjectId; recordedBy: Types.ObjectId | null; createdAt: Date;
  }>;
  idempotencyKey: string;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const positiveCents = { validator: (value: bigint) => value > 0n, message: "El costo debe ser mayor que cero" };

const lineSchema = new Schema<PurchaseLineRecord>({
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  productSnapshot: { type: new Schema({ code: String, name: String }, { _id: false, strict: "throw" }), required: true },
  quantity: { type: Number, required: true, min: 1 },
  receivedQuantity: { type: Number, required: true, min: 0, default: 0 },
  unitCostCents: { type: Schema.Types.BigInt, required: true, validate: positiveCents },
  lineTotalCents: { type: Schema.Types.BigInt, required: true, validate: positiveCents },
  orderId: { type: Schema.Types.ObjectId, ref: "Order", default: null },
  orderItemId: { type: Schema.Types.ObjectId, default: null }
}, { strict: "throw" });

const purchaseSchema = new Schema<PurchaseRecord>({
  code: { type: String, required: true, immutable: true, match: /^ADQ-\d{4}-\d{6,}$/ },
  supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
  supplierSnapshot: { type: new Schema({ code: String, name: String, whatsapp: { type: String, default: null } }, { _id: false, strict: "throw" }), required: true },
  status: { type: String, enum: PURCHASE_STATUSES, required: true },
  lines: { type: [lineSchema], validate: { validator: (value: unknown[]) => value.length >= 1, message: "Sin líneas" } },
  totalCostCents: { type: Schema.Types.BigInt, required: true, validate: positiveCents },
  requestedAt: { type: Date, required: true },
  estimatedArrivalAt: { type: Date, required: true },
  etaHistory: {
    type: [new Schema({ from: Date, to: Date, reason: String, at: Date, by: { type: Schema.Types.ObjectId, default: null } }, { _id: false, strict: "throw" })],
    default: []
  },
  receipts: {
    type: [new Schema({
      at: { type: Date, required: true },
      by: { type: Schema.Types.ObjectId, default: null },
      lines: [new Schema({ lineId: Schema.Types.ObjectId, quantity: Number }, { _id: false, strict: "throw" })],
      notes: { type: String, default: "" },
      idempotencyKey: { type: String, required: true }
    }, { _id: false, strict: "throw" })],
    default: []
  },
  receivedAt: { type: Date, default: null },
  proofFileIds: { type: [{ type: Schema.Types.ObjectId, ref: "File" }], default: [] },
  notes: { type: String, default: "", maxlength: 1000 },
  cancellation: {
    type: new Schema({ reason: String, at: Date, by: { type: Schema.Types.ObjectId, default: null } }, { _id: false, strict: "throw" }),
    default: null
  },
  supplierPayments: {
    type: [new Schema({
      amountCents: { type: Schema.Types.BigInt, required: true },
      paidAt: { type: Date, required: true },
      method: { type: String, required: true },
      reference: { type: String, default: null },
      proofFileIds: [{ type: Schema.Types.ObjectId }],
      status: { type: String, enum: ["ACTIVE", "VOIDED"], required: true },
      voidReason: { type: String, default: null },
      financialMovementId: { type: Schema.Types.ObjectId, required: true },
      recordedBy: { type: Schema.Types.ObjectId, default: null },
      createdAt: { type: Date, required: true }
    }, { strict: "throw" })],
    default: []
  },
  idempotencyKey: { type: String, required: true, maxlength: 140 },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "purchases", strict: "throw", optimisticConcurrency: true });
purchaseSchema.index({ code: 1 }, { unique: true });
purchaseSchema.index({ idempotencyKey: 1 }, { unique: true });
purchaseSchema.index({ status: 1, estimatedArrivalAt: 1 });
purchaseSchema.index({ supplierId: 1, createdAt: -1 });
purchaseSchema.index({ "lines.orderId": 1 });
purchaseSchema.index({ "lines.orderItemId": 1 }, { partialFilterExpression: { "lines.orderItemId": { $type: "objectId" } } });
purchaseSchema.index({ "receipts.idempotencyKey": 1 });

export const PurchaseModel = defineModel<PurchaseRecord>("Purchase", purchaseSchema);
