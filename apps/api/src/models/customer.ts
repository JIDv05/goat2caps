import { Schema, type Types } from "mongoose";
import { HONDURAS_DEPARTMENTS } from "@goat2caps/shared";
import { defineModel } from "./model.js";

/** Cliente registrado por el administrador (no tiene cuenta pública). Teléfonos normalizados con código de país. */
export interface CustomerRecord {
  code: string;
  name: string;
  phone: string;
  whatsapp: string | null;
  department: string | null;
  municipality: string;
  address: string;
  notes: string;
  active: boolean;
  searchText: string;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<CustomerRecord>({
  code: { type: String, required: true, immutable: true, match: /^CLI-\d{6,}$/ },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  phone: { type: String, required: true, match: /^\d{8,15}$/ },
  whatsapp: { type: String, default: null, match: /^\d{8,15}$/ },
  department: { type: String, default: null, enum: [...HONDURAS_DEPARTMENTS, null] },
  municipality: { type: String, default: "", maxlength: 80 },
  address: { type: String, default: "", maxlength: 300 },
  notes: { type: String, default: "", maxlength: 1000 },
  active: { type: Boolean, required: true, default: true },
  searchText: { type: String, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "customers", strict: "throw" });
customerSchema.index({ code: 1 }, { unique: true });
// No es único a propósito: si dos clientes comparten teléfono lo decide el administrador (P-13).
customerSchema.index({ phone: 1 });
customerSchema.index({ active: 1, name: 1 });
customerSchema.index({ department: 1 });
customerSchema.index({ searchText: 1 });

export const CustomerModel = defineModel<CustomerRecord>("Customer", customerSchema);
