import { normalizeText, slugify, type TaxonomyView } from "@goat2caps/shared";
import { Types, type ClientSession, type Model } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { AppError, conflict, notFound } from "../../errors/app-error.js";
import { BrandModel, CategoryModel, ProductModel, type TaxonomyRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { assertFilesOfKind } from "../files/files.service.js";

type TaxonomyDoc = TaxonomyRecord & { _id: Types.ObjectId };

interface TaxonomyInput {
  name?: string | undefined;
  description?: string | undefined;
  imageFileId?: string | null | undefined;
  sortOrder?: number | undefined;
  active?: boolean | undefined;
}

/**
 * Servicio común de marcas y categorías (RN-12): se crean y editan sin tocar código, no se
 * borran (se desactivan) y el nombre es único sin distinguir mayúsculas ni tildes.
 */
function createTaxonomyService(options: {
  model: Model<TaxonomyRecord>;
  entity: "brand" | "category";
  productField: "brandId" | "categoryIds";
  labels: { notFound: string; duplicate: string };
}) {
  const { model, entity, productField, labels } = options;

  function snapshot(doc: TaxonomyDoc) {
    return { name: doc.name, slug: doc.slug, description: doc.description, imageFileId: doc.imageFileId, sortOrder: doc.sortOrder, active: doc.active };
  }

  function toView(doc: TaxonomyDoc, productCount: number): TaxonomyView {
    return {
      id: doc._id.toString(),
      name: doc.name,
      slug: doc.slug,
      description: doc.description,
      imageFileId: doc.imageFileId?.toString() ?? null,
      sortOrder: doc.sortOrder,
      active: doc.active,
      productCount
    };
  }

  async function uniqueSlug(name: string, session: ClientSession, excludeId?: Types.ObjectId): Promise<string> {
    const base = slugify(name);
    for (let suffix = 1; suffix < 100; suffix += 1) {
      const candidate = suffix === 1 ? base : `${base}-${suffix}`;
      const taken = await model.exists({ slug: candidate, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).session(session);
      if (!taken) return candidate;
    }
    throw new AppError(409, "SLUG_EXHAUSTED", "No se pudo generar un identificador único");
  }

  async function assertNameFree(name: string, session: ClientSession, excludeId?: Types.ObjectId) {
    const taken = await model.exists({ nameKey: normalizeText(name), ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).session(session);
    if (taken) throw conflict("DUPLICATE_NAME", labels.duplicate);
  }

  async function productCounts(ids: Types.ObjectId[]): Promise<Map<string, number>> {
    const field = `$${productField}`;
    const pipeline = productField === "categoryIds"
      ? [{ $match: { categoryIds: { $in: ids } } }, { $unwind: field }, { $match: { categoryIds: { $in: ids } } }, { $group: { _id: field, count: { $sum: 1 } } }]
      : [{ $match: { brandId: { $in: ids } } }, { $group: { _id: field, count: { $sum: 1 } } }];
    const rows = await ProductModel.aggregate<{ _id: Types.ObjectId; count: number }>(pipeline);
    return new Map(rows.map((row) => [row._id.toString(), row.count]));
  }

  return {
    async list(filter: { active?: boolean | undefined } = {}): Promise<TaxonomyView[]> {
      const docs = await model.find(filter.active === undefined ? {} : { active: filter.active }).sort({ sortOrder: 1, name: 1 }).lean();
      const counts = await productCounts(docs.map((doc) => doc._id));
      return docs.map((doc) => toView(doc, counts.get(doc._id.toString()) ?? 0));
    },

    async create(input: TaxonomyInput & { name: string }, actor: Actor): Promise<TaxonomyView> {
      if (input.imageFileId) await assertFilesOfKind([input.imageFileId], entity === "brand" ? "BRAND_LOGO" : "PRODUCT_PHOTO");
      const doc = await inTransaction(async (session) => {
        await assertNameFree(input.name, session);
        const [created] = await model.create([{
          name: input.name,
          nameKey: normalizeText(input.name),
          slug: await uniqueSlug(input.name, session),
          description: input.description ?? "",
          imageFileId: input.imageFileId ?? null,
          sortOrder: input.sortOrder ?? 0,
          active: true
        }], { session });
        if (!created) throw new Error(`${entity} was not created`);
        await writeAudit(actor, { action: `${entity}.created`, entity, entityId: created._id, after: snapshot(created) }, session);
        return created.toObject();
      });
      return toView(doc, 0);
    },

    async update(id: string, input: TaxonomyInput, actor: Actor): Promise<TaxonomyView> {
      if (input.imageFileId) await assertFilesOfKind([input.imageFileId], entity === "brand" ? "BRAND_LOGO" : "PRODUCT_PHOTO");
      const doc = await inTransaction(async (session) => {
        const current = await model.findById(id).session(session);
        if (!current) throw notFound(labels.notFound);
        const before = snapshot(current);
        // El slug se conserva al renombrar para no romper enlaces publicados.
        if (input.name !== undefined && normalizeText(input.name) !== current.nameKey) {
          await assertNameFree(input.name, session, current._id);
          current.nameKey = normalizeText(input.name);
        }
        if (input.name !== undefined) current.name = input.name;
        if (input.description !== undefined) current.description = input.description;
        if (input.imageFileId !== undefined) current.imageFileId = input.imageFileId === null ? null : new Types.ObjectId(input.imageFileId);
        if (input.sortOrder !== undefined) current.sortOrder = input.sortOrder;
        if (input.active !== undefined) current.active = input.active;
        await current.save({ session });
        const action = input.active === false && before.active ? "deactivated" : input.active === true && !before.active ? "activated" : "updated";
        await writeAudit(actor, { action: `${entity}.${action}`, entity, entityId: current._id, before, after: snapshot(current) }, session);
        return current.toObject();
      });
      const counts = await productCounts([doc._id]);
      return toView(doc, counts.get(doc._id.toString()) ?? 0);
    },

    /** Usado por productos: las referencias deben existir y estar activas. */
    async assertActive(ids: readonly string[], session?: ClientSession): Promise<void> {
      const unique = Array.from(new Set(ids));
      const count = await model.countDocuments({ _id: { $in: unique }, active: true }).session(session ?? null);
      if (count !== unique.length) {
        throw new AppError(400, entity === "brand" ? "INVALID_BRAND" : "INVALID_CATEGORY",
          entity === "brand" ? "La marca no existe o está inactiva" : "Alguna categoría no existe o está inactiva");
      }
    }
  };
}

export const brandsService = createTaxonomyService({
  model: BrandModel,
  entity: "brand",
  productField: "brandId",
  labels: { notFound: "La marca no existe", duplicate: "Ya existe una marca con ese nombre" }
});

export const categoriesService = createTaxonomyService({
  model: CategoryModel,
  entity: "category",
  productField: "categoryIds",
  labels: { notFound: "La categoría no existe", duplicate: "Ya existe una categoría con ese nombre" }
});
