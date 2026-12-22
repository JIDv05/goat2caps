import { Schema, type Types } from "mongoose";
import { defineModel } from "./model.js";

export interface SupplierRecord {
  code: string;
  tradeName: string;
  nameKey: string;
  contactName: string;
  phone: string | null;
  whatsapp: string | null;
  address: string;
  notes: string;
  defaultLeadTimeDays: number | null;
  active: boolean;
  searchText: string;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const supplierSchema = new Schema<SupplierRecord>({
  code: { type: String, required: true, immutable: true, match: /^PRV-\d{6,}$/ },
  tradeName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  nameKey: { type: String, required: true },
  contactName: { type: String, default: "", maxlength: 80 },
  phone: { type: String, default: null, match: /^\d{8,15}$/ },
  whatsapp: { type: String, default: null, match: /^\d{8,15}$/ },
  address: { type: String, default: "", maxlength: 300 },
  notes: { type: String, default: "", maxlength: 1000 },
  defaultLeadTimeDays: { type: Number, default: null, min: 1, max: 120 },
  active: { type: Boolean, required: true, default: true },
  searchText: { type: String, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "suppliers", strict: "throw" });
supplierSchema.index({ code: 1 }, { unique: true });
supplierSchema.index({ nameKey: 1 }, { unique: true });
supplierSchema.index({ active: 1, tradeName: 1 });
supplierSchema.index({ searchText: 1 });

export const SupplierModel = defineModel<SupplierRecord>("Supplier", supplierSchema);
