import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { AuditLogModel, BrandModel, CategoryModel, InventoryModel, ProductModel } from "../src/models/index.js";
import { INITIAL_BRANDS, INITIAL_CATEGORIES, seedCatalog } from "../src/services/catalog-seed.js";
import { PNG_BYTES, seedTaxonomy } from "./support/catalog.js";
import { startTestDatabase } from "./support/database.js";
import { client, seedRole, seedUser } from "./support/http.js";

let database: Awaited<ReturnType<typeof startTestDatabase>>;
let app: Express;

beforeAll(async () => {
  database = await startTestDatabase();
  app = createApp(database.environment);
});
afterAll(async () => {
  await database.stop();
});
beforeEach(async () => {
  await database.reset();
});

async function adminClient() {
  const { email } = await seedUser();
  const browser = await client(app);
  await browser.login(email);
  return browser;
}

describe("marcas y categorías", () => {
  it("los datos iniciales se crean una sola vez y no reactivan lo desactivado", async () => {
    expect(await seedCatalog()).toEqual({ categories: 4, brands: 4 });
    await BrandModel.updateOne({ name: "Dandy Hats" }, { $set: { active: false } });
    expect(await seedCatalog()).toEqual({ categories: 0, brands: 0 });
    expect((await CategoryModel.find().sort({ sortOrder: 1 }).lean()).map((c) => c.name)).toEqual([...INITIAL_CATEGORIES]);
    expect((await BrandModel.findOne({ name: "Dandy Hats" }).lean())?.active).toBe(false);
    expect(await BrandModel.countDocuments()).toBe(INITIAL_BRANDS.length);
  });

  it("el administrador crea y edita marcas sin tocar código; el nombre no se repite (ni con tildes)", async () => {
    const browser = await adminClient();
    const created = await browser.post("/api/admin/brands").send({ name: "Mitchell & Ness" });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ slug: "mitchell-ness", active: true, productCount: 0 });
    const duplicate = await browser.post("/api/admin/brands").send({ name: "MITCHELL & NESS" });
    expect(duplicate.body.error.code).toBe("DUPLICATE_NAME");

    const renamed = await browser.patch(`/api/admin/brands/${created.body.data.id}`).send({ name: "Mitchell and Ness", active: false });
    expect(renamed.body.data).toMatchObject({ name: "Mitchell and Ness", slug: "mitchell-ness", active: false });
    expect(await AuditLogModel.countDocuments({ action: { $in: ["brand.created", "brand.deactivated"] } })).toBe(2);
  });

  it("categorías: crear, listar solo activas", async () => {
    const browser = await adminClient();
    await browser.post("/api/admin/categories").send({ name: "Fitted" }).expect(201);
    const hidden = await browser.post("/api/admin/categories").send({ name: "Dad hat" });
    await browser.patch(`/api/admin/categories/${hidden.body.data.id}`).send({ active: false }).expect(200);
    const active = await browser.get("/api/admin/categories?active=true").expect(200);
    expect(active.body.data.map((c: { name: string }) => c.name)).toEqual(["Fitted"]);
  });
});

describe("productos", () => {
  it("crea un producto con código, slug, existencias en cero y precio en centavos", async () => {
    const browser = await adminClient();
    const { brandId, categoryId } = await seedTaxonomy();
    const response = await browser.post("/api/admin/products").send({
      name: "59FIFTY Yankees Negra", brandId, categoryIds: [categoryId], price: "L 1,200.00",
      onDemand: { enabled: true }, attributes: { color: "Negro" }
    });
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      code: "PRD-000001", slug: "59fifty-yankees-negra", priceCents: "120000",
      stock: { available: 0, reserved: 0, onHand: 0 }, availability: "ON_DEMAND",
      onDemand: { enabled: true, leadTimeDays: null, effectiveLeadTimeDays: 7 },
      brand: { name: "New Era" }, categories: [{ name: "Snapback" }], published: false
    });
    const stored = await ProductModel.findById(response.body.data.id).lean();
    expect(typeof stored?.priceCents).toBe("bigint");
    expect(await InventoryModel.countDocuments({ productId: stored!._id })).toBe(1);
  });

  it("rechaza marca inactiva, precio inválido y categorías vacías", async () => {
    const browser = await adminClient();
    const { brandId, categoryId } = await seedTaxonomy();
    await BrandModel.updateOne({ _id: brandId }, { $set: { active: false } });
    const base = { name: "Gorra", brandId, categoryIds: [categoryId], price: "500" };
    expect((await browser.post("/api/admin/products").send(base)).body.error.code).toBe("INVALID_BRAND");
    await BrandModel.updateOne({ _id: brandId }, { $set: { active: true } });
    expect((await browser.post("/api/admin/products").send({ ...base, price: "0" })).status).toBe(400);
    expect((await browser.post("/api/admin/products").send({ ...base, price: "1,50" })).status).toBe(400);
    expect((await browser.post("/api/admin/products").send({ ...base, categoryIds: [] })).status).toBe(400);
  });

  it("disponibilidad derivada: sin stock ni encargo → no disponible; publicar no crea unidades", async () => {
    const browser = await adminClient();
    const { brandId, categoryId } = await seedTaxonomy();
    const created = await browser.post("/api/admin/products").send({ name: "Trucker Roja", brandId, categoryIds: [categoryId], price: "650", published: true });
    expect(created.body.data).toMatchObject({ availability: "UNAVAILABLE", published: true, stock: { available: 0 } });
    const unavailable = await browser.get("/api/admin/products?availability=UNAVAILABLE").expect(200);
    expect(unavailable.body.data.total).toBe(1);
  });

  it("editar precio queda auditado con antes y después; archivar despublica", async () => {
    const browser = await adminClient();
    const { brandId, categoryId } = await seedTaxonomy();
    const created = await browser.post("/api/admin/products").send({ name: "Snapback Lakers", brandId, categoryIds: [categoryId], price: "900", published: true });
    const id = created.body.data.id;
    await browser.patch(`/api/admin/products/${id}`).send({ price: "950.50" }).expect(200);
    const audit = await AuditLogModel.findOne({ action: "product.price_changed" }).lean();
    expect(audit?.before).toMatchObject({ priceCents: "90000" });
    expect(audit?.after).toMatchObject({ priceCents: "95050" });
    const archived = await browser.patch(`/api/admin/products/${id}`).send({ active: false });
    expect(archived.body.data).toMatchObject({ active: false, published: false });
    const list = await browser.get("/api/admin/products").expect(200);
    expect(list.body.data.total).toBe(0);
  });

  it("busca sin importar tildes ni mayúsculas", async () => {
    const browser = await adminClient();
    const { brandId, categoryId } = await seedTaxonomy();
    await browser.post("/api/admin/products").send({ name: "Gorra Edición Campeón", brandId, categoryIds: [categoryId], price: "700" });
    const found = await browser.get("/api/admin/products?q=edicion%20campeon").expect(200);
    expect(found.body.data.total).toBe(1);
  });
});

describe("archivos", () => {
  it("sube una foto real (validada por firma), la reutiliza si es idéntica y la sirve públicamente", async () => {
    const browser = await adminClient();
    const upload = await browser.post("/api/admin/files?kind=PRODUCT_PHOTO").set("Content-Type", "application/octet-stream").send(PNG_BYTES);
    expect(upload.status).toBe(201);
    expect(upload.body.data).toMatchObject({ kind: "PRODUCT_PHOTO", contentType: "image/png" });
    const again = await browser.post("/api/admin/files?kind=PRODUCT_PHOTO").set("Content-Type", "application/octet-stream").send(PNG_BYTES);
    expect(again.body.data.id).toBe(upload.body.data.id);

    const anonymous = await client(app);
    const served = await anonymous.agent.get(upload.body.data.url).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    });
    expect(served.status).toBe(200);
    expect(served.headers["content-type"]).toBe("image/png");
    expect(Buffer.compare(served.body as Buffer, PNG_BYTES)).toBe(0);
  });

  it("rechaza archivos que no son imágenes aunque digan serlo", async () => {
    const browser = await adminClient();
    const fake = await browser.post("/api/admin/files?kind=PRODUCT_PHOTO").set("Content-Type", "image/png").send(Buffer.from("<script>alert(1)</script>"));
    expect(fake.status).toBe(415);
    const kind = await browser.post("/api/admin/files?kind=PAYMENT_PROOF").set("Content-Type", "image/png").send(PNG_BYTES);
    expect(kind.body.error.code).toBe("INVALID_FILE_KIND");
  });

  it("un producto solo acepta fotos existentes", async () => {
    const browser = await adminClient();
    const { brandId, categoryId } = await seedTaxonomy();
    const upload = await browser.post("/api/admin/files?kind=PRODUCT_PHOTO").set("Content-Type", "application/octet-stream").send(PNG_BYTES);
    const ok = await browser.post("/api/admin/products").send({
      name: "Con foto", brandId, categoryIds: [categoryId], price: "800", photos: [{ fileId: upload.body.data.id, alt: "Frente" }]
    });
    expect(ok.body.data.photos[0]).toMatchObject({ alt: "Frente", url: `/api/public/files/${upload.body.data.id}` });
    const bad = await browser.post("/api/admin/products").send({
      name: "Sin foto", brandId, categoryIds: [categoryId], price: "800", photos: [{ fileId: "0123456789abcdef01234567" }]
    });
    expect(bad.body.error.code).toBe("INVALID_FILE_REFERENCE");
  });

  it("un rol solo de lectura ve el catálogo pero no puede crear", async () => {
    await seedRole("lectura", ["catalog:read"]);
    const { email } = await seedUser({ roleKey: "lectura" });
    const reader = await client(app);
    await reader.login(email);
    await reader.get("/api/admin/products").expect(200);
    await reader.post("/api/admin/brands").send({ name: "X marca" }).expect(403);
  });
});
