import {
  normalizeText, productAvailability, slugify, type Page, type ProductAvailability, type ProductView
} from "@goat2caps/shared";
import { Types, type ClientSession, type PipelineStage } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { AppError, notFound } from "../../errors/app-error.js";
import { BrandModel, InventoryModel, ProductModel, SettingModel, type ProductRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { nextCode } from "../../services/counters.js";
import { assertFilesOfKind, fileUrl } from "../files/files.service.js";
import { createInventoryFor } from "../inventory/inventory.service.js";
import { brandsService, categoriesService } from "./taxonomy.service.js";

export interface ProductInput {
  name?: string | undefined;
  description?: string | undefined;
  brandId?: string | undefined;
  categoryIds?: string[] | undefined;
  price?: bigint | undefined;
  photos?: Array<{ fileId: string; alt?: string | undefined }> | undefined;
  attributes?: { color?: string | undefined; material?: string | undefined; closure?: string | undefined; fit?: string | undefined } | undefined;
  onDemand?: { enabled: boolean; leadTimeDays?: number | null | undefined; referenceCost?: bigint | null | undefined } | undefined;
  published?: boolean | undefined;
  featured?: boolean | undefined;
  active?: boolean | undefined;
}

type ProductDoc = ProductRecord & { _id: Types.ObjectId };

/** Texto de búsqueda sin tildes: nombre, código, color y material. */
function searchTextOf(product: Pick<ProductRecord, "name" | "code" | "attributes">, brandName: string): string {
  return normalizeText([product.name, product.code, brandName, product.attributes.color, product.attributes.material].filter(Boolean).join(" "));
}

function cleanAttributes(attributes: NonNullable<ProductInput["attributes"]>): ProductRecord["attributes"] {
  return Object.fromEntries(Object.entries(attributes).filter(([, value]) => typeof value === "string" && value.length > 0));
}

function snapshot(product: ProductDoc) {
  return {
    code: product.code,
    name: product.name,
    brandId: product.brandId,
    categoryIds: product.categoryIds,
    priceCents: product.priceCents.toString(),
    onDemand: {
      enabled: product.onDemand.enabled,
      leadTimeDays: product.onDemand.leadTimeDays,
      referenceCostCents: product.onDemand.referenceCostCents?.toString() ?? null
    },
    photos: product.photos.map((photo) => photo.fileId),
    published: product.published,
    featured: product.featured,
    active: product.active
  };
}

async function uniqueSlug(name: string, session: ClientSession): Promise<string> {
  const base = slugify(name);
  for (let suffix = 1; suffix < 200; suffix += 1) {
    const candidate = suffix === 1 ? base : `${base}-${suffix}`;
    if (!(await ProductModel.exists({ slug: candidate }).session(session))) return candidate;
  }
  throw new AppError(409, "SLUG_EXHAUSTED", "No se pudo generar un identificador único para el producto");
}

async function brandName(brandId: Types.ObjectId, session: ClientSession): Promise<string> {
  return (await BrandModel.findById(brandId).session(session).select("name").lean())?.name ?? "";
}

async function validateReferences(input: ProductInput, session: ClientSession): Promise<void> {
  if (input.brandId) await brandsService.assertActive([input.brandId], session);
  if (input.categoryIds) await categoriesService.assertActive(input.categoryIds, session);
  if (input.photos) await assertFilesOfKind(input.photos.map((photo) => photo.fileId), "PRODUCT_PHOTO");
}

export async function createProduct(input: ProductInput & { name: string; brandId: string; categoryIds: string[]; price: bigint }, actor: Actor) {
  const id = await inTransaction(async (session) => {
    await validateReferences(input, session);
    const code = await nextCode("PRD", { session });
    const attributes = cleanAttributes(input.attributes ?? {});
    const brandId = new Types.ObjectId(input.brandId);
    const [product] = await ProductModel.create([{
      code,
      slug: await uniqueSlug(input.name, session),
      name: input.name,
      description: input.description ?? "",
      brandId,
      categoryIds: input.categoryIds.map((categoryId) => new Types.ObjectId(categoryId)),
      priceCents: input.price,
      photos: (input.photos ?? []).map((photo) => ({ fileId: new Types.ObjectId(photo.fileId), alt: photo.alt ?? "" })),
      attributes,
      onDemand: {
        enabled: input.onDemand?.enabled ?? false,
        leadTimeDays: input.onDemand?.leadTimeDays ?? null,
        referenceCostCents: input.onDemand?.referenceCost ?? null
      },
      published: input.published ?? false,
      featured: input.featured ?? false,
      active: true,
      searchText: searchTextOf({ name: input.name, code, attributes }, await brandName(brandId, session)),
      createdBy: actor.userId,
      updatedBy: actor.userId
    }], { session });
    if (!product) throw new Error("Product was not created");
    await createInventoryFor(product._id, session);
    await writeAudit(actor, { action: "product.created", entity: "product", entityId: product._id, after: snapshot(product.toObject()) }, session);
    return product._id;
  });
  return getProduct(id.toString());
}

export async function updateProduct(id: string, input: ProductInput, actor: Actor) {
  await inTransaction(async (session) => {
    const product = await ProductModel.findById(id).session(session);
    if (!product) throw notFound("El producto no existe");
    const before = snapshot(product.toObject());
    await validateReferences(input, session);

    if (input.name !== undefined) product.name = input.name; // el slug se conserva: no rompe enlaces
    if (input.description !== undefined) product.description = input.description;
    if (input.brandId !== undefined) product.brandId = new Types.ObjectId(input.brandId);
    if (input.categoryIds !== undefined) product.categoryIds = input.categoryIds.map((categoryId) => new Types.ObjectId(categoryId));
    if (input.price !== undefined) product.priceCents = input.price;
    if (input.photos !== undefined) {
      product.photos = input.photos.map((photo) => ({ fileId: new Types.ObjectId(photo.fileId), alt: photo.alt ?? "" })) as typeof product.photos;
    }
    if (input.attributes !== undefined) product.attributes = cleanAttributes(input.attributes);
    if (input.onDemand !== undefined) {
      product.onDemand = {
        enabled: input.onDemand.enabled,
        leadTimeDays: input.onDemand.leadTimeDays === undefined ? product.onDemand.leadTimeDays : input.onDemand.leadTimeDays,
        referenceCostCents: input.onDemand.referenceCost === undefined ? product.onDemand.referenceCostCents : input.onDemand.referenceCost
      };
    }
    if (input.published !== undefined) product.published = input.published;
    if (input.featured !== undefined) product.featured = input.featured;
    if (input.active !== undefined) {
      product.active = input.active;
      // Un producto archivado no puede quedar publicado.
      if (!input.active) product.published = false;
    }
    product.searchText = searchTextOf(product, await brandName(product.brandId, session));
    product.updatedBy = actor.userId;
    await product.save({ session });

    const after = snapshot(product.toObject());
    const action = before.priceCents !== after.priceCents ? "product.price_changed"
      : before.published !== after.published ? (after.published ? "product.published" : "product.unpublished")
        : before.active !== after.active ? (after.active ? "product.restored" : "product.archived")
          : "product.updated";
    await writeAudit(actor, { action, entity: "product", entityId: product._id, before, after }, session);
  });
  return getProduct(id);
}

// --- Lectura ---

function lookupStages(): PipelineStage[] {
  return [
    { $lookup: { from: "inventories", localField: "_id", foreignField: "productId", as: "inventory" } },
    { $lookup: { from: "brands", localField: "brandId", foreignField: "_id", as: "brand" } },
    { $lookup: { from: "categories", localField: "categoryIds", foreignField: "_id", as: "categories" } }
  ];
}

async function defaultLeadTimeDays(): Promise<number> {
  const settings = await SettingModel.findOne().sort({ version: -1 }).select("defaultLeadTimeDays").lean();
  return settings?.defaultLeadTimeDays ?? 7;
}

function toView(row: Record<string, any>, leadTimeDefault: number): ProductView {
  const inventory = row.inventory?.[0] ?? { available: 0, reserved: 0 };
  const categoriesById = new Map<string, { _id: Types.ObjectId; name: string }>((row.categories ?? []).map((category: { _id: Types.ObjectId; name: string }) => [category._id.toString(), category]));
  return {
    id: row._id.toString(),
    code: row.code,
    slug: row.slug,
    name: row.name,
    description: row.description,
    brand: { id: row.brandId.toString(), name: row.brand?.[0]?.name ?? "" },
    categories: row.categoryIds.map((categoryId: Types.ObjectId) => ({
      id: categoryId.toString(),
      name: categoriesById.get(categoryId.toString())?.name ?? ""
    })),
    priceCents: BigInt(row.priceCents).toString(),
    photos: row.photos.map((photo: { fileId: Types.ObjectId; alt: string }) => ({
      fileId: photo.fileId.toString(),
      url: fileUrl({ _id: photo.fileId, public: true }),
      alt: photo.alt
    })),
    attributes: row.attributes ?? {},
    onDemand: {
      enabled: row.onDemand.enabled,
      leadTimeDays: row.onDemand.leadTimeDays,
      effectiveLeadTimeDays: row.onDemand.leadTimeDays ?? leadTimeDefault,
      referenceCostCents: row.onDemand.referenceCostCents === null || row.onDemand.referenceCostCents === undefined
        ? null : BigInt(row.onDemand.referenceCostCents).toString()
    },
    stock: { available: inventory.available, reserved: inventory.reserved, onHand: inventory.available + inventory.reserved },
    availability: productAvailability({ available: inventory.available, onDemandEnabled: row.onDemand.enabled }),
    published: row.published,
    featured: row.featured,
    active: row.active,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString()
  };
}

export async function getProduct(id: string): Promise<ProductView> {
  if (!Types.ObjectId.isValid(id)) throw notFound("El producto no existe");
  const [row] = await ProductModel.aggregate([{ $match: { _id: new Types.ObjectId(id) } }, ...lookupStages()]);
  if (!row) throw notFound("El producto no existe");
  return toView(row, await defaultLeadTimeDays());
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function availabilityMatch(availability: ProductAvailability): Record<string, unknown> {
  if (availability === "IN_STOCK") return { "inventory.0.available": { $gt: 0 } };
  if (availability === "ON_DEMAND") return { "inventory.0.available": 0, "onDemand.enabled": true };
  return { "inventory.0.available": 0, "onDemand.enabled": false };
}

export async function listProducts(query: {
  page: number; limit: number; q?: string | undefined; brandId?: string | undefined; categoryId?: string | undefined;
  published?: "true" | "false" | undefined; active?: "true" | "false" | undefined; availability?: ProductAvailability | undefined;
}): Promise<Page<ProductView>> {
  const match: Record<string, unknown> = {};
  if (query.q) match.searchText = new RegExp(escapeRegex(normalizeText(query.q)));
  if (query.brandId) match.brandId = new Types.ObjectId(query.brandId);
  if (query.categoryId) match.categoryIds = new Types.ObjectId(query.categoryId);
  if (query.published) match.published = query.published === "true";
  match.active = query.active ? query.active === "true" : true;

  const [result] = await ProductModel.aggregate<{ rows: Array<Record<string, any>>; total: Array<{ count: number }> }>([
    { $match: match },
    { $lookup: { from: "inventories", localField: "_id", foreignField: "productId", as: "inventory" } },
    ...(query.availability ? [{ $match: availabilityMatch(query.availability) }] : []),
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $facet: {
        rows: [
          { $skip: (query.page - 1) * query.limit },
          { $limit: query.limit },
          { $lookup: { from: "brands", localField: "brandId", foreignField: "_id", as: "brand" } },
          { $lookup: { from: "categories", localField: "categoryIds", foreignField: "_id", as: "categories" } }
        ],
        total: [{ $count: "count" }]
      }
    }
  ]);
  const leadTimeDefault = await defaultLeadTimeDays();
  return {
    items: (result?.rows ?? []).map((row) => toView(row, leadTimeDefault)),
    page: query.page,
    limit: query.limit,
    total: result?.total[0]?.count ?? 0
  };
}

/** Para pruebas y para futuras fases: existencias crudas de un producto. */
export async function stockOf(productId: Types.ObjectId) {
  return InventoryModel.findOne({ productId, variantId: null }).lean();
}
