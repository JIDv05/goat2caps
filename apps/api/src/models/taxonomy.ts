import { Schema, type Types } from "mongoose";
import { defineModel } from "./model.js";

/** Marcas y categorías comparten forma: entidades administrables (RN-12), nunca se borran. */
export interface TaxonomyRecord {
  name: string;
  nameKey: string;
  slug: string;
  description: string;
  imageFileId: Types.ObjectId | null;
  sortOrder: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function taxonomySchema(collection: string) {
  const schema = new Schema<TaxonomyRecord>({
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    /** Nombre normalizado (sin tildes ni mayúsculas) para impedir duplicados como "New Era" / "new era". */
    nameKey: { type: String, required: true },
    slug: { type: String, required: true, match: /^[a-z0-9-]{1,80}$/ },
    description: { type: String, default: "", maxlength: 500 },
    imageFileId: { type: Schema.Types.ObjectId, ref: "File", default: null },
    sortOrder: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, required: true, default: true }
  }, { timestamps: true, collection, strict: "throw" });
  schema.index({ slug: 1 }, { unique: true });
  schema.index({ nameKey: 1 }, { unique: true });
  schema.index({ active: 1, sortOrder: 1, name: 1 });
  return schema;
}

export const BrandModel = defineModel<TaxonomyRecord>("Brand", taxonomySchema("brands"));
export const CategoryModel = defineModel<TaxonomyRecord>("Category", taxonomySchema("categories"));
