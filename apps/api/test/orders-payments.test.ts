import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { FinancialMovementModel, InventoryModel, OrderModel, PaymentModel } from "../src/models/index.js";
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
  const product = async (name: string, price: string, onDemand: boolean) =>
    (await browser.post("/api/admin/products").send({ name, brandId, categoryIds: [categoryId], price, onDemand: { enabled: onDemand } })).body.data.id as string;
  const customerId = (await browser.post("/api/admin/customers").send({ name: "Carlos Mejía", phone: "9876-5432" })).body.data.id as string;
  const proof = (await browser.post("/api/admin/payments/proofs").set("Content-Type", "application/octet-stream").send(PNG_BYTES)).body.data.id as string;
  return { browser, product, customerId, proof };
}

function createOrder(browser: Browser, body: Record<string, unknown>, idempotencyKey = key()) {
  return browser.post("/api/admin/orders").set("Idempotency-Key", idempotencyKey).send(body);
}

function pay(browser: Browser, orderId: string, amount: string, proof: string, extra: Record<string, unknown> = {}) {
  return browser.post(`/api/admin/orders/${orderId}/payments`).set("Idempotency-Key", key()).send({
    amount, method: "BANK_TRANSFER", paidAt: "2026-12-22", bankName: "BAC", bankReference: `REF-${randomUUID().slice(0, 8)}`, proofFileIds: [proof], ...extra
  });
}

describe("pedido por encargo con adelanto del 50 % (RN-01, RN-05)", () => {
  it("ejemplo del dueño: L 1,200 → adelanto 600; el comprobante no cuenta hasta verificarse", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("59FIFTY Yankees", "1200", true);
    const order = await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] });
    expect(order.status).toBe(201);
    expect(order.body.data).toMatchObject({
      code: expect.stringMatching(/^PED-\d{4}-000001$/), status: "REGISTERED",
      totalCents: "120000", depositRequiredCents: "60000", paidVerifiedCents: "0", balanceDueCents: "120000",
      items: [{ fulfillment: "ON_DEMAND", procurementStatus: "PENDING", unitPriceCents: "120000" }]
    });
    const orderId = order.body.data.id;

    const noProof = await browser.post(`/api/admin/orders/${orderId}/payments`).set("Idempotency-Key", key())
      .send({ amount: "600", method: "BANK_TRANSFER", paidAt: "2026-12-22", bankReference: "123" });
    expect(noProof.status).toBe(400);

    const payment = await pay(browser, orderId, "600", proof);
    expect(payment.body.data).toMatchObject({ type: "DEPOSIT", status: "SUBMITTED", amountCents: "60000" });
    const submitted = await browser.get(`/api/admin/orders/${orderId}`);
    expect(submitted.body.data).toMatchObject({ status: "REGISTERED", paidVerifiedCents: "0", pendingVerificationCents: "60000" });
    expect(await FinancialMovementModel.countDocuments()).toBe(0);

    const verified = await browser.post(`/api/admin/payments/${payment.body.data.id}/verify`).send({});
    expect(verified.body.data).toMatchObject({ status: "VERIFIED", verifiedBy: { name: expect.stringMatching(/Usuario/) } });
    const confirmed = await browser.get(`/api/admin/orders/${orderId}`);
    expect(confirmed.body.data).toMatchObject({ status: "CONFIRMED", paidVerifiedCents: "60000", balanceDueCents: "60000", pendingVerificationCents: "0" });
    expect(confirmed.body.data.depositVerifiedAt).not.toBeNull();
    const ledger = await FinancialMovementModel.find().lean();
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ type: "CUSTOMER_PAYMENT_IN", direction: "IN", amountCents: 60000n });
  });

  it("varios abonos: el pedido se confirma cuando lo VERIFICADO alcanza el adelanto (D-05)", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("Trucker Roja", "1200", true);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data.id;
    const first = await pay(browser, orderId, "300", proof);
    const second = await pay(browser, orderId, "300", proof);
    await browser.post(`/api/admin/payments/${first.body.data.id}/verify`).send({}).expect(200);
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data.status).toBe("REGISTERED");
    await browser.post(`/api/admin/payments/${second.body.data.id}/verify`).send({}).expect(200);
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data.status).toBe("CONFIRMED");
  });

  it("un abono no puede superar lo pendiente, contando los que esperan verificación (T-24)", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("Snapback", "1000", true);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data.id;
    await pay(browser, orderId, "800", proof).then((response) => expect(response.status).toBe(201));
    const tooMuch = await pay(browser, orderId, "300", proof);
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error).toMatchObject({ code: "AMOUNT_EXCEEDS_BALANCE", details: { remainingCents: "20000" } });
  });

  it("no se puede encargar un producto que no acepta encargos", async () => {
    const { browser, product, customerId } = await setup();
    const productId = await product("Solo stock", "500", false);
    const response = await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] });
    expect(response.body.error.code).toBe("PRODUCT_NOT_ON_DEMAND");
  });
});

describe("pedido de stock y pedido mixto (D-02, D-03, T-25)", () => {
  async function withStock(browser: Browser, productId: string, quantity: number) {
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity }).expect(201);
  }

  it("registrar reserva las unidades; sin stock suficiente no se crea nada", async () => {
    const { browser, product, customerId } = await setup();
    const productId = await product("Dodgers Azul", "900", false);
    await withStock(browser, productId, 2);
    const tooMany = await createOrder(browser, { customerId, items: [{ productId, quantity: 3, fulfillment: "STOCK" }] });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(await OrderModel.countDocuments()).toBe(0);
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 2, reserved: 0 });

    const ok = await createOrder(browser, { customerId, items: [{ productId, quantity: 2, fulfillment: "STOCK" }] });
    expect(ok.body.data.items[0]).toMatchObject({ stockReserved: true });
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 0, reserved: 2 });
  });

  it("stock con adelanto verificado → esperando saldo; pagado completo → listo para entregar", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("Lakers", "1000", false);
    await withStock(browser, productId, 1);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "STOCK" }] })).body.data.id;
    const deposit = await pay(browser, orderId, "500", proof);
    await browser.post(`/api/admin/payments/${deposit.body.data.id}/verify`).send({}).expect(200);
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data.status).toBe("AWAITING_BALANCE");
    const balance = await pay(browser, orderId, "500", proof);
    expect(balance.body.data.type).toBe("BALANCE");
    await browser.post(`/api/admin/payments/${balance.body.data.id}/verify`).send({}).expect(200);
    const paid = (await browser.get(`/api/admin/orders/${orderId}`)).body.data;
    expect(paid).toMatchObject({ status: "READY_FOR_DELIVERY", balanceDueCents: "0" });
    expect(paid.fullyPaidAt).not.toBeNull();
  });

  it("un pedido mixto queda confirmado hasta que llegue lo encargado, aunque se pague completo", async () => {
    const { browser, product, customerId, proof } = await setup();
    const stockId = await product("En stock", "600", false);
    const onDemandId = await product("Por encargo", "600", true);
    await withStock(browser, stockId, 1);
    const order = await createOrder(browser, { customerId, items: [
      { productId: stockId, quantity: 1, fulfillment: "STOCK" },
      { productId: onDemandId, quantity: 1, fulfillment: "ON_DEMAND" }
    ] });
    expect(order.body.data).toMatchObject({ totalCents: "120000", depositRequiredCents: "60000" });
    const full = await pay(browser, order.body.data.id, "1200", proof);
    await browser.post(`/api/admin/payments/${full.body.data.id}/verify`).send({}).expect(200);
    expect((await browser.get(`/api/admin/orders/${order.body.data.id}`)).body.data).toMatchObject({ status: "CONFIRMED", balanceDueCents: "0" });
  });
});

describe("envío nacional (D-06)", () => {
  it("se suma al total y al saldo, no al 50 %; no puede dejar el total por debajo de lo abonado", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("New Era", "1200", true);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }], shipping: "150" })).body.data.id;
    const order = (await browser.get(`/api/admin/orders/${orderId}`)).body.data;
    expect(order).toMatchObject({ totalCents: "135000", depositRequiredCents: "60000", shippingCents: "15000" });

    const full = await pay(browser, orderId, "1350", proof);
    await browser.post(`/api/admin/payments/${full.body.data.id}/verify`).send({}).expect(200);
    const lower = await browser.patch(`/api/admin/orders/${orderId}/shipping`).send({ shipping: "" });
    expect(lower.body.error.code).toBe("TOTAL_BELOW_PAYMENTS");
    const higher = await browser.patch(`/api/admin/orders/${orderId}/shipping`).send({ shipping: "200" });
    expect(higher.body.data).toMatchObject({ totalCents: "140000", balanceDueCents: "5000" });
  });
});

describe("verificación de pagos", () => {
  it("un abono se verifica una sola vez; el rechazado no cuenta y su referencia puede reutilizarse", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("Gorra", "1000", true);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data.id;
    const first = await pay(browser, orderId, "500", proof, { bankReference: "778899" });
    const duplicate = await pay(browser, orderId, "500", proof, { bankName: "bac", bankReference: "778-899" });
    expect(duplicate.body.error.code).toBe("DUPLICATE_REFERENCE");

    const rejected = await browser.post(`/api/admin/payments/${first.body.data.id}/reject`).send({ reason: "La referencia no aparece en el banco" });
    expect(rejected.body.data).toMatchObject({ status: "REJECTED", rejectionReason: "La referencia no aparece en el banco" });
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data).toMatchObject({ paidVerifiedCents: "0", pendingVerificationCents: "0" });
    await browser.post(`/api/admin/payments/${first.body.data.id}/verify`).send({}).expect(409);

    const retry = await pay(browser, orderId, "500", proof, { bankReference: "778899" });
    expect(retry.status).toBe(201);
    await browser.post(`/api/admin/payments/${retry.body.data.id}/verify`).send({}).expect(200);
    const twice = await browser.post(`/api/admin/payments/${retry.body.data.id}/verify`).send({});
    expect(twice.body.error.code).toBe("PAYMENT_NOT_PENDING");
    expect(await FinancialMovementModel.countDocuments()).toBe(1);
  });

  it("solo quien tiene payments:verify verifica; registrar no basta (la web no decide)", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("Gorra", "1000", true);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data.id;
    await seedRole("cajero", ["orders:read", "payments:read", "payments:register"]);
    const { email } = await seedUser({ roleKey: "cajero" });
    const cashier = await client(app);
    await cashier.login(email);
    const payment = await pay(cashier, orderId, "500", proof);
    expect(payment.status).toBe(201);
    await cashier.post(`/api/admin/payments/${payment.body.data.id}/verify`).send({}).expect(403);
    expect((await PaymentModel.findById(payment.body.data.id).lean())?.status).toBe("SUBMITTED");
  });

  it("verificar dos abonos del mismo pedido a la vez suma ambos correctamente", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("Gorra", "1000", true);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data.id;
    const a = await pay(browser, orderId, "250", proof);
    const b = await pay(browser, orderId, "250", proof);
    await Promise.all([
      browser.post(`/api/admin/payments/${a.body.data.id}/verify`).send({}),
      browser.post(`/api/admin/payments/${b.body.data.id}/verify`).send({})
    ]);
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data).toMatchObject({ status: "CONFIRMED", paidVerifiedCents: "50000", pendingVerificationCents: "0" });
  });

  it("el libro financiero y los montos de pagos no se pueden alterar", async () => {
    const { browser, product, customerId, proof } = await setup();
    const productId = await product("Gorra", "1000", true);
    const orderId = (await createOrder(browser, { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data.id;
    const payment = await pay(browser, orderId, "500", proof);
    await browser.post(`/api/admin/payments/${payment.body.data.id}/verify`).send({}).expect(200);
    await expect(FinancialMovementModel.updateOne({}, { $set: { amountCents: 1n } })).rejects.toThrow(/append-only/);
    const stored = await PaymentModel.findById(payment.body.data.id);
    stored!.amountCents = 1n;
    await expect(stored!.save()).rejects.toThrow(/immutable/);
    expect((await PaymentModel.findById(payment.body.data.id).lean())?.amountCents).toBe(50000n);
  });

  it("reintentar con la misma clave no duplica pedidos", async () => {
    const { browser, product, customerId } = await setup();
    const productId = await product("Gorra", "1000", true);
    const sameKey = key();
    const body = { customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] };
    const first = await createOrder(browser, body, sameKey);
    const second = await createOrder(browser, body, sameKey);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(await OrderModel.countDocuments()).toBe(1);
  });
});
