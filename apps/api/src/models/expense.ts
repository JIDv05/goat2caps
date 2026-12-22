import { Schema, type Types } from "mongoose";
import { PAYMENT_METHODS } from "@goat2caps/shared";
import { defineModel } from "./model.js";

/** Gasto operativo. No se borra: se anula con motivo y su egreso se revierte en el libro. */
export interface ExpenseRecord {
  code: string;
  category: string;
  categoryKey: string;
  description: string;
  amountCents: bigint;
  spentAt: Date;
  method: string;
  reference: string | null;
  supplierId: Types.ObjectId | null;
  proofFileIds: Types.ObjectId[];
  status: "ACTIVE" | "VOIDED";
  voidReason: string | null;
  voidedBy: Types.ObjectId | null;
  voidedAt: Date | null;
  financialMovementId: Types.ObjectId | null;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<ExpenseRecord>({
  code: { type: String, required: true, immutable: true, match: /^GAS-\d{4}-\d{6,}$/ },
  category: { type: String, required: true, maxlength: 60 },
  categoryKey: { type: String, required: true },
  description: { type: String, required: true, maxlength: 300 },
  amountCents: {
    type: Schema.Types.BigInt, required: true, immutable: true,
    validate: { validator: (value: bigint) => value > 0n, message: "El monto debe ser mayor que cero" }
  },
  spentAt: { type: Date, required: true },
  method: { type: String, enum: PAYMENT_METHODS, required: true },
  reference: { type: String, default: null, maxlength: 60 },
  supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", default: null },
  proofFileIds: { type: [{ type: Schema.Types.ObjectId, ref: "File" }], default: [] },
  status: { type: String, enum: ["ACTIVE", "VOIDED"], required: true, default: "ACTIVE" },
  voidReason: { type: String, default: null, maxlength: 300 },
  voidedBy: { type: Schema.Types.ObjectId, default: null },
  voidedAt: { type: Date, default: null },
  financialMovementId: { type: Schema.Types.ObjectId, default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "expenses", strict: "throw" });
expenseSchema.index({ code: 1 }, { unique: true });
expenseSchema.index({ spentAt: -1 });
expenseSchema.index({ categoryKey: 1, spentAt: -1 });
expenseSchema.index({ status: 1, spentAt: -1 });

export const ExpenseModel = defineModel<ExpenseRecord>("Expense", expenseSchema);
