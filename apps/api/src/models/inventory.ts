import { Schema, type Types } from "mongoose";
import { defineModel } from "./model.js";

/**
 * Existencias de un producto (una por producto; `variantId` reservado para variantes, P-06).
 * `available` = libres para vender; `reserved` = apartadas para pedidos. onHand = suma.
 * Nunca se escriben a mano: solo cambian con movimientos, dentro de una transacción.
 */
export interface InventoryRecord {
  productId: Types.ObjectId;
  variantId: Types.ObjectId | null;
  available: number;
  reserved: number;
  createdAt: Date;
  updatedAt: Date;
}

const inventorySchema = new Schema<InventoryRecord>({
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  variantId: { type: Schema.Types.ObjectId, default: null },
  available: { type: Number, required: true, min: 0, default: 0 },
  reserved: { type: Number, required: true, min: 0, default: 0 }
}, { timestamps: true, collection: "inventories", strict: "throw" });
inventorySchema.index({ productId: 1, variantId: 1 }, { unique: true });
inventorySchema.index({ available: 1 });

export const InventoryModel = defineModel<InventoryRecord>("Inventory", inventorySchema);
