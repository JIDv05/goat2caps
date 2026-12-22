import { Schema, type Types } from "mongoose";
import { INVENTORY_MOVEMENT_TYPES, type InventoryMovementType } from "@goat2caps/shared";
import { appendOnly } from "./append-only.js";
import { defineModel } from "./model.js";

/** Historial de existencias, solo inserción (docs/03 §3.7). */
export interface InventoryMovementRecord {
  productId: Types.ObjectId;
  variantId: Types.ObjectId | null;
  type: InventoryMovementType;
  quantity: number;
  availableBefore: number;
  availableAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  unitCostCents: bigint | null;
  reason: string | null;
  orderId: Types.ObjectId | null;
  orderItemId: Types.ObjectId | null;
  purchaseId: Types.ObjectId | null;
  idempotencyKey: string;
  recordedBy: Types.ObjectId | null;
  createdAt: Date;
}

const inventoryMovementSchema = new Schema<InventoryMovementRecord>({
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  variantId: { type: Schema.Types.ObjectId, default: null },
  type: { type: String, enum: INVENTORY_MOVEMENT_TYPES, required: true },
  quantity: { type: Number, required: true, min: 1 },
  availableBefore: { type: Number, required: true, min: 0 },
  availableAfter: { type: Number, required: true, min: 0 },
  reservedBefore: { type: Number, required: true, min: 0 },
  reservedAfter: { type: Number, required: true, min: 0 },
  unitCostCents: {
    type: Schema.Types.BigInt,
    default: null,
    validate: { validator: (value: bigint | null) => value === null || value >= 0n, message: "Costo negativo" }
  },
  reason: { type: String, default: null, maxlength: 300 },
  orderId: { type: Schema.Types.ObjectId, default: null },
  orderItemId: { type: Schema.Types.ObjectId, default: null },
  purchaseId: { type: Schema.Types.ObjectId, default: null },
  idempotencyKey: { type: String, required: true, minlength: 8, maxlength: 128 },
  recordedBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "inventory_movements", versionKey: false, strict: "throw" });
inventoryMovementSchema.index({ productId: 1, createdAt: -1, _id: -1 });
inventoryMovementSchema.index({ orderId: 1 }, { partialFilterExpression: { orderId: { $type: "objectId" } } });
inventoryMovementSchema.index({ purchaseId: 1 }, { partialFilterExpression: { purchaseId: { $type: "objectId" } } });
inventoryMovementSchema.index({ idempotencyKey: 1 }, { unique: true });
appendOnly(inventoryMovementSchema, "Inventory movements");

export const InventoryMovementModel = defineModel<InventoryMovementRecord>("InventoryMovement", inventoryMovementSchema);
