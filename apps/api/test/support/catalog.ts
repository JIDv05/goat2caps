import { BrandModel, CategoryModel } from "../../src/models/index.js";

/** PNG mínimo válido (1×1). */
export const PNG_BYTES = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201e2219bc90000000049454e44ae426082",
  "hex"
);

export async function seedTaxonomy() {
  const brand = await BrandModel.create({ name: "New Era", nameKey: "new era", slug: "new-era", active: true });
  const category = await CategoryModel.create({ name: "Snapback", nameKey: "snapback", slug: "snapback", active: true });
  return { brandId: brand._id.toString(), categoryId: category._id.toString() };
}
