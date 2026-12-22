import { Schema, type Types } from "mongoose";
import { DELIVERY_STATUSES, DELIVERY_TYPES, type DeliveryStatus, type DeliveryType } from "@goat2caps/shared";
import { defineModel } from "./model.js";

export interface DeliveryRecord {
  code: string;
  orderId: Types.ObjectId;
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
  shippingCostCents: bigint;
  scheduledAt: Date | null;
  dispatchedAt: Date | null;
  deliveredAt: Date | null;
  notes: string;
  history: Array<{ to: DeliveryStatus; at: Date; by: Types.ObjectId | null; reason: string | null }>;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const deliverySchema = new Schema<DeliveryRecord>({
  code: { type: String, required: true, immutable: true, match: /^ENT-\d{4}-\d{6,}$/ },
  orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, immutable: true },
  type: { type: String, enum: DELIVERY_TYPES, required: true, immutable: true },
  status: { type: String, enum: DELIVERY_STATUSES, required: true },
  recipientName: { type: String, required: true, maxlength: 100 },
  recipientPhone: { type: String, required: true, match: /^\d{8,15}$/ },
  address: { type: String, default: "", maxlength: 300 },
  meetingPoint: { type: String, default: "", maxlength: 300 },
  department: { type: String, default: null },
  municipality: { type: String, default: "", maxlength: 80 },
  carrier: { type: String, default: "", maxlength: 80 },
  trackingNumber: { type: String, default: "", maxlength: 80 },
  shippingCostCents: {
    type: Schema.Types.BigInt, required: true,
    validate: { validator: (value: bigint) => value >= 0n, message: "Costo negativo" }
  },
  scheduledAt: { type: Date, default: null },
  dispatchedAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  notes: { type: String, default: "", maxlength: 300 },
  history: {
    type: [new Schema({
      to: { type: String, enum: DELIVERY_STATUSES, required: true },
      at: { type: Date, required: true },
      by: { type: Schema.Types.ObjectId, default: null },
      reason: { type: String, default: null }
    }, { _id: false, strict: "throw" })],
    default: []
  },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "deliveries", strict: "throw" });
deliverySchema.index({ code: 1 }, { unique: true });
deliverySchema.index({ orderId: 1, createdAt: -1 });
deliverySchema.index({ status: 1, scheduledAt: 1 });
deliverySchema.index({ trackingNumber: 1 }, { partialFilterExpression: { trackingNumber: { $gt: "" } } });

export const DeliveryModel = defineModel<DeliveryRecord>("Delivery", deliverySchema);
