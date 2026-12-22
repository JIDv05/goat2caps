import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { Types } from "mongoose";
import { createApp } from "../src/app.js";
import { inTransaction } from "../src/database/transaction.js";
import { InventoryModel, InventoryMovementModel } from "../src/models/index.js";
import { applyMovement } from "../src/modules/inventory/inventory.service.js";
import { SYSTEM_ACTOR } from "../src/services/audit.js";
import { seedTaxonomy } from "./support/catalog.js";
import { startTestDatabase } from "./support/database.js";
import { client, seedUser } from "./support/http.js";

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

async function setup() {
  const { email } = await seedUser();
  const browser = await client(app);
  await browser.login(email);
  const { brandId, categoryId } = await seedTaxonomy();
  const product = await browser.post("/api/admin/products").send({ name: "59FIFTY Dodgers", brandId, categoryIds: [categoryId], price: "1200" });
  return { browser, productId: product.body.data.id as string };
}

const key = () => randomUUID();

describe("inventario", () => {
  it("una entrada suma unidades, deja historial y cambia la disponibilidad del producto", async () => {
    const { browser, productId } = await setup();
    const entry = await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 5, unitCost: "650.00" });
    expect(entry.status).toBe(201);
    expect(entry.body.data).toMatchObject({ type: "ENTRY", quantity: 5, availableBefore: 0, availableAfter: 5, unitCostCents: "65000" });
    const product = await browser.get(`/api/admin/products/${productId}`).expect(200);
    expect(product.body.data).toMatchObject({ availability: "IN_STOCK", stock: { available: 5, onHand: 5 } });
    const history = await browser.get(`/api/admin/inventory/${productId}/movements`).expect(200);
    expect(history.body.data.items[0].recordedBy.name).toMatch(/Usuario/);
  });

  it("reintentar con la misma clave no duplica la entrada", async () => {
    const { browser, productId } = await setup();
    const sameKey = key();
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", sameKey).send({ quantity: 3 }).expect(201);
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", sameKey).send({ quantity: 3 }).expect(201);
    expect((await InventoryModel.findOne({ productId }).lean())?.available).toBe(3);
    const reused = await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", sameKey).send({ quantity: 4 });
    expect(reused.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const missing = await browser.post(`/api/admin/inventory/${productId}/entries`).send({ quantity: 1 });
    expect(missing.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("un ajuste exige motivo y nunca deja existencias negativas", async () => {
    const { browser, productId } = await setup();
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 2 }).expect(201);
    const noReason = await browser.post(`/api/admin/inventory/${productId}/adjustments`).set("Idempotency-Key", key()).send({ direction: "OUT", quantity: 1 });
    expect(noReason.status).toBe(400);
    const tooMany = await browser.post(`/api/admin/inventory/${productId}/adjustments`).set("Idempotency-Key", key()).send({ direction: "OUT", quantity: 3, reason: "Conteo físico" });
    expect(tooMany.body.error.code).toBe("INSUFFICIENT_STOCK");
    const ok = await browser.post(`/api/admin/inventory/${productId}/adjustments`).set("Idempotency-Key", key()).send({ direction: "OUT", quantity: 1, reason: "Gorra dañada en bodega" });
    expect(ok.body.data).toMatchObject({ type: "ADJUSTMENT_OUT", availableAfter: 1, reason: "Gorra dañada en bodega" });
  });

  it("dos reservas simultáneas por la última unidad: solo una gana (sin sobreventa)", async () => {
    const { browser, productId } = await setup();
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 1 }).expect(201);
    const reserve = () => inTransaction((session) => applyMovement({
      productId: new Types.ObjectId(productId), type: "RESERVE", quantity: 1, idempotencyKey: `test:${key()}`
    }, SYSTEM_ACTOR, session));
    const results = await Promise.allSettled([reserve(), reserve(), reserve()]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result) => result.status === "rejected") as PromiseRejectedResult[];
    expect(rejected.every((result) => (result.reason as { code?: string }).code === "INSUFFICIENT_STOCK")).toBe(true);
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 0, reserved: 1 });
  });

  it("reserva, liberación y salida mantienen available + reserved coherentes", async () => {
    const { browser, productId } = await setup();
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 3 }).expect(201);
    const id = new Types.ObjectId(productId);
    const run = (type: "RESERVE" | "RELEASE" | "SALE_OUT", quantity: number) =>
      inTransaction((session) => applyMovement({ productId: id, type, quantity, idempotencyKey: `test:${key()}` }, SYSTEM_ACTOR, session));
    await run("RESERVE", 2);
    await run("RELEASE", 1);
    await run("SALE_OUT", 1);
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 2, reserved: 0 });
    await expect(run("SALE_OUT", 1)).rejects.toMatchObject({ code: "INSUFFICIENT_RESERVED" });
  });

  it("el historial es de solo inserción y el validador de la base impide existencias negativas", async () => {
    const { browser, productId } = await setup();
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 1 }).expect(201);
    await expect(InventoryMovementModel.updateOne({}, { $set: { quantity: 99 } })).rejects.toThrow(/append-only/);
    await expect(InventoryModel.collection.updateOne({ productId: new Types.ObjectId(productId) }, { $set: { available: -1 } })).rejects.toThrow();
  });

  it("lista existencias con filtros", async () => {
    const { browser, productId } = await setup();
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 4 }).expect(201);
    const available = await browser.get("/api/admin/inventory?stock=available").expect(200);
    expect(available.body.data.items[0]).toMatchObject({ code: "PRD-000001", brandName: "New Era", available: 4, onHand: 4 });
    const empty = await browser.get("/api/admin/inventory?stock=empty").expect(200);
    expect(empty.body.data.total).toBe(0);
  });
});
