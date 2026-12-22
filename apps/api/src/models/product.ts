import { Schema, type Types } from "mongoose";
import { defineModel } from "./model.js";

/**
 * Modelo comercial publicado (docs/03 §3.5). No representa unidades: las existencias viven en
 * `inventories`. Un mismo producto puede tener stock y aceptar encargos a la vez.
 */
export interface ProductRecord {
  code: string;
  slug: string;
  name: string;
  description: string;
  brandId: Types.ObjectId;
  categoryIds: Types.ObjectId[];
  priceCents: bigint;
  photos: Array<{ fileId: Types.ObjectId; alt: string }>;
  attributes: { color?: string; material?: string; closure?: string; fit?: string };
  onDemand: { enabled: boolean; leadTimeDays: number | null; referenceCostCents: bigint | null };
  published: boolean;
  featured: boolean;
  active: boolean;
  searchText: string;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const nonNegativeCents = {
  validator: (value: bigint | null) => value === null || value >= 0n,
  message: "El importe no puede ser negativo"
};

type OnDemand = ProductRecord["onDemand"];
const onDemandSchema = new Schema<OnDemand>({
  enabled: { type: Boolean, required: true, default: false },
  leadTimeDays: { type: Number, default: null, min: 1, max: 120 },
  referenceCostCents: { type: Schema.Types.BigInt, default: null, validate: nonNegativeCents }
}, { _id: false, strict: "throw" });

const productSchema = new Schema<ProductRecord>({
  code: { type: String, required: true, immutable: true, match: /^PRD-\d{6,}$/ },
  slug: { type: String, required: true, match: /^[a-z0-9-]{1,100}$/ },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  description: { type: String, default: "", maxlength: 4000 },
  brandId: { type: Schema.Types.ObjectId, ref: "Brand", required: true },
  categoryIds: {
    type: [{ type: Schema.Types.ObjectId, ref: "Category" }],
    validate: { validator: (value: unknown[]) => value.length >= 1 && value.length <= 5, message: "1 a 5 categorías" }
  },
  priceCents: {
    type: Schema.Types.BigInt,
    required: true,
    validate: { validator: (value: bigint) => value > 0n, message: "El precio debe ser mayor que cero" }
  },
  photos: {
    type: [new Schema({
      fileId: { type: Schema.Types.ObjectId, ref: "File", required: true },
      alt: { type: String, default: "", maxlength: 150 }
    }, { _id: false, strict: "throw" })],
    default: []
  },
  attributes: {
    type: new Schema({
      color: { type: String, maxlength: 60 },
      material: { type: String, maxlength: 60 },
      closure: { type: String, maxlength: 60 },
      fit: { type: String, maxlength: 60 }
    }, { _id: false, strict: "throw" }),
    default: () => ({})
  },
  onDemand: { type: onDemandSchema, default: () => ({ enabled: false, leadTimeDays: null, referenceCostCents: null }) },
  published: { type: Boolean, required: true, default: false },
  featured: { type: Boolean, required: true, default: false },
  active: { type: Boolean, required: true, default: true },
  searchText: { type: String, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "products", strict: "throw" });
productSchema.index({ code: 1 }, { unique: true });
productSchema.index({ slug: 1 }, { unique: true });
productSchema.index({ published: 1, active: 1, brandId: 1, priceCents: 1 });
productSchema.index({ published: 1, active: 1, categoryIds: 1, priceCents: 1 });
productSchema.index({ published: 1, active: 1, featured: 1 });
productSchema.index({ published: 1, active: 1, createdAt: -1 });
productSchema.index({ searchText: 1 });

export const ProductModel = defineModel<ProductRecord>("Product", productSchema);
