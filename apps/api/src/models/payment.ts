import { Schema, type Types } from "mongoose";
import { PAYMENT_METHODS, PAYMENT_STATUSES, PAYMENT_TYPES, type PaymentMethod, type PaymentStatus, type PaymentType } from "@goat2caps/shared";
import { defineModel } from "./model.js";

/**
 * Abono de un cliente (RN-04). Monto, tipo y método no cambian después de registrarse; el estado
 * solo avanza SUBMITTED → VERIFIED | REJECTED, una vez.
 */
export interface PaymentRecord {
  code: string;
  orderId: Types.ObjectId;
  type: PaymentType;
  method: PaymentMethod;
  amountCents: bigint;
  paidAt: Date;
  bankName: string | null;
  bankReference: string | null;
  /** Banco + referencia normalizados, para detectar el mismo comprobante dos veces. */
  referenceKey: string | null;
  proofFileIds: Types.ObjectId[];
  notes: string;
  status: PaymentStatus;
  registeredBy: Types.ObjectId | null;
  verifiedBy: Types.ObjectId | null;
  verifiedAt: Date | null;
  rejectionReason: string | null;
  financialMovementId: Types.ObjectId | null;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<PaymentRecord>({
  code: { type: String, required: true, immutable: true, match: /^PAG-\d{4}-\d{6,}$/ },
  orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, immutable: true },
  type: { type: String, enum: PAYMENT_TYPES, required: true, immutable: true },
  method: { type: String, enum: PAYMENT_METHODS, required: true, immutable: true },
  amountCents: {
    type: Schema.Types.BigInt, required: true, immutable: true,
    validate: { validator: (value: bigint) => value > 0n, message: "El monto debe ser mayor que cero" }
  },
  paidAt: { type: Date, required: true },
  bankName: { type: String, default: null, maxlength: 60 },
  bankReference: { type: String, default: null, maxlength: 60 },
  referenceKey: { type: String, default: null },
  proofFileIds: { type: [{ type: Schema.Types.ObjectId, ref: "File" }], default: [] },
  notes: { type: String, default: "", maxlength: 300 },
  status: { type: String, enum: PAYMENT_STATUSES, required: true, default: "SUBMITTED" },
  registeredBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  verifiedAt: { type: Date, default: null },
  rejectionReason: { type: String, default: null, maxlength: 300 },
  financialMovementId: { type: Schema.Types.ObjectId, ref: "FinancialMovement", default: null },
  idempotencyKey: { type: String, required: true, maxlength: 140 }
}, { timestamps: true, collection: "payments", strict: "throw" });
paymentSchema.index({ code: 1 }, { unique: true });
paymentSchema.index({ idempotencyKey: 1 }, { unique: true });
paymentSchema.index({ orderId: 1, createdAt: 1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ referenceKey: 1 }, { partialFilterExpression: { referenceKey: { $type: "string" } } });

export const PaymentModel = defineModel<PaymentRecord>("Payment", paymentSchema);
