import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { InventoryModel, InventoryMovementModel, OrderModel, PurchaseModel } from "../src/models/index.js";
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

type Browser = Awaited<ReturnType<typeof client>>;
const key = () => randomUUID();

async function setup() {
  const { email } = await seedUser();
  const browser = await client(app);
  await browser.login(email);
  const { brandId, categoryId } = await seedTaxonomy();
  const productId = (await browser.post("/api/admin/products").send({ name: "59FIFTY Yankees", brandId, categoryIds: [categoryId], price: "1200", onDemand: { enabled: true } })).body.data.id as string;
  const customerId = (await browser.post("/api/admin/customers").send({ name: "Carlos Mejía", phone: "9876-5432" })).body.data.id as string;
  const supplierId = (await browser.post("/api/admin/suppliers").send({ tradeName: "Distribuidora Caps", defaultLeadTimeDays: 7 })).body.data.id as string;
  const proof = (await browser.post("/api/admin/payments/proofs").set("Content-Type", "application/octet-stream").send(PNG_BYTES)).body.data.id as string;
  return { browser, productId, customerId, supplierId, proof };
}

async function onDemandOrder(browser: Browser, customerId: string, productId: string, proof: string, payDeposit: boolean, quantity = 1) {
  const order = (await browser.post("/api/admin/orders").set("Idempotency-Key", key()).send({ customerId, items: [{ productId, quantity, fulfillment: "ON_DEMAND" }] })).body.data;
  if (payDeposit) {
    const amount = (Number(order.depositRequiredCents) / 100).toFixed(2);
    const payment = await browser.post(`/api/admin/orders/${order.id}/payments`).set("Idempotency-Key", key())
      .send({ amount, method: "BANK_TRANSFER", paidAt: "2026-12-22", bankReference: randomUUID().slice(0, 10), proofFileIds: [proof] });
    await browser.post(`/api/admin/payments/${payment.body.data.id}/verify`).send({}).expect(200);
  }
  return (await browser.get(`/api/admin/orders/${order.id}`)).body.data;
}

function requestPurchase(browser: Browser, body: Record<string, unknown>) {
  return browser.post("/api/admin/purchases").set("Idempotency-Key", key()).send(body);
}

describe("adquisiciones ligadas a encargos", () => {
  it("sin adelanto verificado no se puede pedir al proveedor (RN-02)", async () => {
    const { browser, productId, customerId, supplierId, proof } = await setup();
    const order = await onDemandOrder(browser, customerId, productId, proof, false);
    const response = await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("DEPOSIT_NOT_VERIFIED");
    expect(await PurchaseModel.countDocuments()).toBe(0);
  });

  it("con adelanto verificado: solicitud → pedido en adquisición; encargos pendientes listados", async () => {
    const { browser, productId, customerId, supplierId, proof } = await setup();
    const order = await onDemandOrder(browser, customerId, productId, proof, true);
    const pending = await browser.get("/api/admin/purchases/pending-order-items").expect(200);
    expect(pending.body.data).toEqual([expect.objectContaining({ orderCode: order.code, itemId: order.items[0].id, quantity: 1 })]);

    const purchase = await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] });
    expect(purchase.status).toBe(201);
    expect(purchase.body.data).toMatchObject({ code: expect.stringMatching(/^ADQ-/), status: "REQUESTED", totalCostCents: "65000", lines: [{ order: { code: order.code } }] });
    const days = (Date.parse(purchase.body.data.estimatedArrivalAt) - Date.parse(purchase.body.data.requestedAt)) / 86_400_000;
    expect(Math.round(days)).toBe(7);

    const updated = (await browser.get(`/api/admin/orders/${order.id}`)).body.data;
    expect(updated).toMatchObject({ status: "IN_ACQUISITION", items: [{ procurementStatus: "REQUESTED", purchaseId: purchase.body.data.id }] });
    expect((await browser.get("/api/admin/purchases/pending-order-items")).body.data).toEqual([]);
    const again = await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] });
    expect(again.body.error.code).toBe("ORDER_ITEM_ALREADY_REQUESTED");
  });

  it("la línea debe coincidir en producto y cantidad con el pedido", async () => {
    const { browser, productId, customerId, supplierId, proof } = await setup();
    const order = await onDemandOrder(browser, customerId, productId, proof, true, 2);
    const wrong = await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] });
    expect(wrong.body.error.code).toBe("ORDER_ITEM_MISMATCH");
  });

  it("nada se marca recibido sin confirmación; al recibir, entra al stock apartado y el pedido espera el saldo (RN-09, RN-10)", async () => {
    const { browser, productId, customerId, supplierId, proof } = await setup();
    const order = await onDemandOrder(browser, customerId, productId, proof, true);
    const purchase = (await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] })).body.data;
    expect((await PurchaseModel.findById(purchase.id).lean())?.receivedAt).toBeNull();

    const received = await browser.post(`/api/admin/purchases/${purchase.id}/receive`).set("Idempotency-Key", key())
      .send({ lines: [{ lineId: purchase.lines[0].id, quantity: 1 }] });
    expect(received.body.data).toMatchObject({ status: "RECEIVED", lines: [{ receivedQuantity: 1 }] });
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 0, reserved: 1 });
    const movements = await InventoryMovementModel.find({ purchaseId: purchase.id }).sort({ createdAt: 1 }).lean();
    expect(movements.map((movement) => movement.type)).toEqual(["PURCHASE_RECEIPT", "RESERVE"]);
    expect(movements[1]?.orderId?.toString()).toBe(order.id);

    const after = (await browser.get(`/api/admin/orders/${order.id}`)).body.data;
    expect(after).toMatchObject({ status: "AWAITING_BALANCE", balanceDueCents: "60000", items: [{ procurementStatus: "RECEIVED" }] });
    expect((await OrderModel.findById(order.id).lean())?.items[0]?.unitCostCents).toBe(65000n);
  });

  it("recepción parcial, sin exceder lo pendiente, y reintento idempotente", async () => {
    const { browser, productId, customerId, supplierId, proof } = await setup();
    const order = await onDemandOrder(browser, customerId, productId, proof, true, 2);
    const purchase = (await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 2, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] })).body.data;
    const sameKey = key();
    const first = await browser.post(`/api/admin/purchases/${purchase.id}/receive`).set("Idempotency-Key", sameKey).send({ lines: [{ lineId: purchase.lines[0].id, quantity: 1 }] });
    expect(first.body.data.status).toBe("PARTIALLY_RECEIVED");
    await browser.post(`/api/admin/purchases/${purchase.id}/receive`).set("Idempotency-Key", sameKey).send({ lines: [{ lineId: purchase.lines[0].id, quantity: 1 }] }).expect(200);
    expect((await InventoryModel.findOne({ productId }).lean())?.reserved).toBe(1);
    expect((await browser.get(`/api/admin/orders/${order.id}`)).body.data.status).toBe("IN_ACQUISITION");

    const tooMany = await browser.post(`/api/admin/purchases/${purchase.id}/receive`).set("Idempotency-Key", key()).send({ lines: [{ lineId: purchase.lines[0].id, quantity: 2 }] });
    expect(tooMany.body.error.code).toBe("RECEIVED_EXCEEDS_PENDING");
  });

  it("cancelar una adquisición sin recepciones devuelve el encargo a 'por encargar'", async () => {
    const { browser, productId, customerId, supplierId, proof } = await setup();
    const order = await onDemandOrder(browser, customerId, productId, proof, true);
    const purchase = (await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] })).body.data;
    const cancelled = await browser.post(`/api/admin/purchases/${purchase.id}/cancel`).send({ reason: "El proveedor no tiene ese modelo" });
    expect(cancelled.body.data).toMatchObject({ status: "CANCELLED", cancellation: { reason: "El proveedor no tiene ese modelo" } });
    expect((await browser.get(`/api/admin/orders/${order.id}`)).body.data).toMatchObject({ status: "CONFIRMED", items: [{ procurementStatus: "PENDING", purchaseId: null }] });
  });

  it("mover la fecha estimada exige motivo y deja historial", async () => {
    const { browser, productId, customerId, supplierId, proof } = await setup();
    const order = await onDemandOrder(browser, customerId, productId, proof, true);
    const purchase = (await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] })).body.data;
    expect((await browser.patch(`/api/admin/purchases/${purchase.id}/eta`).send({ estimatedArrivalAt: "2027-01-10" })).status).toBe(400);
    const moved = await browser.patch(`/api/admin/purchases/${purchase.id}/eta`).send({ estimatedArrivalAt: "2027-01-10", reason: "El proveedor atrasó el envío" });
    expect(moved.body.data.etaHistory).toEqual([expect.objectContaining({ reason: "El proveedor atrasó el envío" })]);
    expect((await browser.get(`/api/admin/orders/${order.id}`)).body.data.items[0].estimatedArrivalAt).toBe(moved.body.data.estimatedArrivalAt);
  });
});

describe("reposición de stock", () => {
  it("una línea sin pedido entra como stock disponible al recibirla", async () => {
    const { browser, productId, supplierId } = await setup();
    const purchase = (await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 5, unitCost: "600" }] })).body.data;
    await browser.post(`/api/admin/purchases/${purchase.id}/receive`).set("Idempotency-Key", key()).send({ lines: [{ lineId: purchase.lines[0].id, quantity: 5 }] }).expect(200);
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 5, reserved: 0 });
  });

  it("recibir exige purchases:receive", async () => {
    const { browser, productId, supplierId } = await setup();
    const purchase = (await requestPurchase(browser, { supplierId, lines: [{ productId, quantity: 1, unitCost: "600" }] })).body.data;
    await seedRole("compras", ["purchases:read", "purchases:write"]);
    const { email } = await seedUser({ roleKey: "compras" });
    const buyer = await client(app);
    await buyer.login(email);
    await buyer.post(`/api/admin/purchases/${purchase.id}/receive`).set("Idempotency-Key", key()).send({ lines: [{ lineId: purchase.lines[0].id, quantity: 1 }] }).expect(403);
  });
});
