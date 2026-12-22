import { normalizeText, slugify } from "@goat2caps/shared";
import { BrandModel, CategoryModel, type TaxonomyRecord } from "../models/index.js";
import type { Model } from "mongoose";

/** Categorías y marcas iniciales indicadas por el dueño (sección 7 del encargo). */
export const INITIAL_CATEGORIES = ["New Era", "Gorras deportivas", "Trucker", "Snapback"] as const;
export const INITIAL_BRANDS = ["New Era", "Goorin Bros.", "Dandy Hats", "Barbas Hats"] as const;

async function upsertAll(model: Model<TaxonomyRecord>, names: readonly string[]): Promise<number> {
  let created = 0;
  for (const [index, name] of names.entries()) {
    const result = await model.updateOne(
      { nameKey: normalizeText(name) },
      { $setOnInsert: { name, nameKey: normalizeText(name), slug: slugify(name), description: "", imageFileId: null, sortOrder: index, active: true } },
      { upsert: true }
    );
    created += result.upsertedCount;
  }
  return created;
}

/**
 * Idempotente: solo crea lo que falta y nunca modifica ni reactiva lo que el administrador ya
 * editó o desactivó.
 */
export async function seedCatalog(): Promise<{ categories: number; brands: number }> {
  return {
    categories: await upsertAll(CategoryModel, INITIAL_CATEGORIES),
    brands: await upsertAll(BrandModel, INITIAL_BRANDS)
  };
}
