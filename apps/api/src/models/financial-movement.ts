import { Schema, type Types } from "mongoose";
import { appendOnly } from "./append-only.js";
import { defineModel } from "./model.js";

export const FINANCIAL_MOVEMENT_TYPES = ["CUSTOMER_PAYMENT_IN", "CUSTOMER_REFUND_OUT", "SUPPLIER_PAYMENT_OUT", "EXPENSE_OUT", "REVERSAL"] as const;
export type FinancialMovementType = (typeof FINANCIAL_MOVEMENT_TYPES)[number];

/** Libro financiero (ADR-08): solo inserción; una corrección es un movimiento nuevo enlazado. */
export interface FinancialMovementRecord {
  type: FinancialMovementType;
  direction: "IN" | "OUT";
  amountCents: bigint;
  occurredAt: Date;
  orderId: Types.ObjectId | null;
  paymentId: Types.ObjectId | null;
  purchaseId: Types.ObjectId | null;
  expenseId: Types.ObjectId | null;
  reversesMovementId: Types.ObjectId | null;
  description: string;
  recordedBy: Types.ObjectId | null;
  idempotencyKey: string;
  createdAt: Date;
}

const financialMovementSchema = new Schema<FinancialMovementRecord>({
  type: { type: String, enum: FINANCIAL_MOVEMENT_TYPES, required: true },
  direction: { type: String, enum: ["IN", "OUT"], required: true },
  amountCents: {
    type: Schema.Types.BigInt, required: true,
    validate: { validator: (value: bigint) => value > 0n, message: "El monto debe ser mayor que cero" }
  },
  occurredAt: { type: Date, required: true },
  orderId: { type: Schema.Types.ObjectId, default: null },
  paymentId: { type: Schema.Types.ObjectId, default: null },
  purchaseId: { type: Schema.Types.ObjectId, default: null },
  expenseId: { type: Schema.Types.ObjectId, default: null },
  reversesMovementId: { type: Schema.Types.ObjectId, default: null },
  description: { type: String, required: true, maxlength: 300 },
  recordedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  idempotencyKey: { type: String, required: true, maxlength: 140 }
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "financial_movements", versionKey: false, strict: "throw" });
financialMovementSchema.index({ occurredAt: -1 });
financialMovementSchema.index({ type: 1, occurredAt: -1 });
financialMovementSchema.index({ orderId: 1 }, { partialFilterExpression: { orderId: { $type: "objectId" } } });
financialMovementSchema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: "objectId" } } });
financialMovementSchema.index({ reversesMovementId: 1 }, { unique: true, partialFilterExpression: { reversesMovementId: { $type: "objectId" } } });
financialMovementSchema.index({ idempotencyKey: 1 }, { unique: true });
appendOnly(financialMovementSchema, "Financial movements");

export const FinancialMovementModel = defineModel<FinancialMovementRecord>("FinancialMovement", financialMovementSchema);
