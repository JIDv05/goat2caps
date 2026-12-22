import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { FinancialMovementModel, InventoryModel, InventoryMovementModel } from "../src/models/index.js";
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
  const productId = (await browser.post("/api/admin/products").send({ name: "Snapback Lakers", brandId, categoryIds: [categoryId], price: "1000", onDemand: { enabled: true } })).body.data.id as string;
  await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 3 }).expect(201);
  const customerId = (await browser.post("/api/admin/customers").send({ name: "Carlos Mejía", phone: "9876-5432" })).body.data.id as string;
  const proof = (await browser.post("/api/admin/payments/proofs").set("Content-Type", "application/octet-stream").send(PNG_BYTES)).body.data.id as string;
  return { browser, productId, customerId, proof };
}

async function pay(browser: Browser, orderId: string, amount: string, proof: string, verify = true) {
  const payment = await browser.post(`/api/admin/orders/${orderId}/payments`).set("Idempotency-Key", key())
    .send({ amount, method: "BANK_TRANSFER", paidAt: "2026-12-22", bankReference: randomUUID().slice(0, 10), proofFileIds: [proof] });
  if (verify) await browser.post(`/api/admin/payments/${payment.body.data.id}/verify`).send({}).expect(200);
  return payment.body.data.id as string;
}

async function stockOrder(browser: Browser, customerId: string, productId: string) {
  return (await browser.post("/api/admin/orders").set("Idempotency-Key", key()).send({ customerId, items: [{ productId, quantity: 1, fulfillment: "STOCK" }] })).body.data.id as string;
}

const local = { type: "LOCAL", recipientName: "Carlos Mejía", recipientPhone: "9876-5432", meetingPoint: "Mall Multiplaza, entrada principal" };

describe("entregas (RN-03)", () => {
  it("no se programa una entrega con saldo pendiente", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "500", proof);
    const response = await browser.post(`/api/admin/orders/${orderId}/deliveries`).send(local);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({ code: "BALANCE_PENDING", details: { balanceDueCents: "50000" } });
  });

  it("flujo completo: pagado → programada → en camino → entregada; la gorra sale del inventario", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "1000", proof);
    const delivery = await browser.post(`/api/admin/orders/${orderId}/deliveries`).send(local);
    expect(delivery.status).toBe(201);
    expect(delivery.body.data).toMatchObject({ code: expect.stringMatching(/^ENT-/), status: "SCHEDULED", recipientPhone: "50498765432" });
    const id = delivery.body.data.id;
    await browser.post(`/api/admin/deliveries/${id}/complete`).send({}).expect(409);
    await browser.post(`/api/admin/deliveries/${id}/dispatch`).send({}).expect(200);
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data.status).toBe("IN_DELIVERY");
    const done = await browser.post(`/api/admin/deliveries/${id}/complete`).send({});
    expect(done.body.data.status).toBe("DELIVERED");
    const order = (await browser.get(`/api/admin/orders/${orderId}`)).body.data;
    expect(order).toMatchObject({ status: "DELIVERED", deliveries: [{ status: "DELIVERED" }] });
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 2, reserved: 0 });
    expect(await InventoryMovementModel.countDocuments({ orderId, type: "SALE_OUT" })).toBe(1);
  });

  it("entrega nacional: el costo de envío se suma al saldo y bloquea hasta cobrarlo (D-06)", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "1000", proof);
    const national = { type: "NATIONAL", recipientName: "Carlos Mejía", recipientPhone: "9876-5432", department: "Cortés", municipality: "San Pedro Sula", address: "Col. Trejo, casa 12", carrier: "Cargo Expreso", shippingCost: "150" };
    const blocked = await browser.post(`/api/admin/orders/${orderId}/deliveries`).send(national);
    expect(blocked.body.error.code).toBe("BALANCE_PENDING");
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data).toMatchObject({ shippingCents: "15000", balanceDueCents: "15000", status: "AWAITING_BALANCE" });
    await pay(browser, orderId, "150", proof);
    const scheduled = await browser.post(`/api/admin/orders/${orderId}/deliveries`).send(national);
    expect(scheduled.body.data).toMatchObject({ type: "NATIONAL", carrier: "Cargo Expreso", shippingCostCents: "15000" });
  });

  it("si el envío sube después de programar, no se despacha hasta cobrar la diferencia", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "1000", proof);
    const delivery = (await browser.post(`/api/admin/orders/${orderId}/deliveries`).send(local)).body.data;
    await browser.patch(`/api/admin/orders/${orderId}/shipping`).send({ shipping: "100" }).expect(200);
    const dispatch = await browser.post(`/api/admin/deliveries/${delivery.id}/dispatch`).send({});
    expect(dispatch.body.error.code).toBe("BALANCE_PENDING");
  });

  it("una entrega fallida se puede volver a despachar; cancelarla devuelve el pedido a 'listo'", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "1000", proof);
    const id = (await browser.post(`/api/admin/orders/${orderId}/deliveries`).send(local)).body.data.id;
    await browser.post(`/api/admin/deliveries/${id}/dispatch`).send({}).expect(200);
    const failed = await browser.post(`/api/admin/deliveries/${id}/fail`).send({ reason: "El cliente no llegó al punto" });
    expect(failed.body.data.history.at(-1)).toMatchObject({ to: "FAILED", reason: "El cliente no llegó al punto" });
    await browser.post(`/api/admin/deliveries/${id}/dispatch`).send({}).expect(200);
    await browser.post(`/api/admin/deliveries/${id}/cancel`).send({ reason: "Se reprograma para otro día" }).expect(200);
    expect((await browser.get(`/api/admin/orders/${orderId}`)).body.data.status).toBe("READY_FOR_DELIVERY");
  });
});

describe("cancelaciones negociadas (RN-08)", () => {
  it("cancelar libera el stock apartado y no mueve dinero", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "500", proof);
    const cancelled = await browser.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: "El cliente ya no la quiere" });
    expect(cancelled.body.data).toMatchObject({
      status: "CANCELLED",
      cancellation: { resolution: "PENDING_NEGOTIATION", advancePaidCents: "50000", refundedCents: "0", statusAtCancellation: "AWAITING_BALANCE" }
    });
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 3, reserved: 0 });
    expect(await FinancialMovementModel.countDocuments({ type: "CUSTOMER_REFUND_OUT" })).toBe(0);
    await browser.post(`/api/admin/orders/${orderId}/payments`).set("Idempotency-Key", key())
      .send({ amount: "100", method: "CASH", paidAt: "2026-12-22" }).expect(409);
  });

  it("resolución: devolución parcial registrada a mano; el ingreso original queda y la salida se agrega", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "500", proof);
    await browser.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: "El cliente ya no la quiere" }).expect(200);
    expect((await browser.post(`/api/admin/orders/${orderId}/cancellation/resolve`).send({ refundAmount: "600", notes: "Acordado por WhatsApp" })).body.error.code).toBe("INVALID_REFUND");
    expect((await browser.post(`/api/admin/orders/${orderId}/cancellation/resolve`).send({ refundAmount: "300", notes: "Acordado por WhatsApp" })).body.error.code).toBe("REFUND_DETAILS_REQUIRED");

    const resolved = await browser.post(`/api/admin/orders/${orderId}/cancellation/resolve`).send({
      refundAmount: "300", notes: "Se devuelve la mitad del adelanto, acordado por WhatsApp",
      refund: { method: "BANK_TRANSFER", paidAt: "2026-12-23", bankName: "BAC", bankReference: "DEV-001", proofFileIds: [proof] }
    });
    expect(resolved.body.data.cancellation).toMatchObject({ resolution: "PARTIAL_REFUND", refundedCents: "30000", retainedCents: "20000", refund: { bankReference: "DEV-001" } });
    const ledger = await FinancialMovementModel.find({ orderId }).sort({ createdAt: 1 }).lean();
    expect(ledger.map((movement) => [movement.type, movement.amountCents])).toEqual([["CUSTOMER_PAYMENT_IN", 50000n], ["CUSTOMER_REFUND_OUT", 30000n]]);
    const again = await browser.post(`/api/admin/orders/${orderId}/cancellation/resolve`).send({ refundAmount: "0", notes: "Otro intento" });
    expect(again.body.error.code).toBe("ALREADY_RESOLVED");
  });

  it("un abono enviado antes de cancelar se verifica y entra en la negociación", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    const pendingId = await pay(browser, orderId, "500", proof, false);
    await browser.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: "El cliente ya no la quiere" }).expect(200);
    const blocked = await browser.post(`/api/admin/orders/${orderId}/cancellation/resolve`).send({ refundAmount: "", notes: "Se retiene todo" });
    expect(blocked.body.error.code).toBe("PAYMENTS_PENDING");
    await browser.post(`/api/admin/payments/${pendingId}/verify`).send({}).expect(200);
    const resolved = await browser.post(`/api/admin/orders/${orderId}/cancellation/resolve`).send({ refundAmount: "", notes: "Se retiene todo según lo acordado" });
    expect(resolved.body.data.cancellation).toMatchObject({ resolution: "FULL_RETENTION", advancePaidCents: "50000", retainedCents: "50000" });
  });

  it("no se cancela un pedido entregado ni uno con entrega activa; resolver exige payments:refund", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const orderId = await stockOrder(browser, customerId, productId);
    await pay(browser, orderId, "1000", proof);
    const delivery = (await browser.post(`/api/admin/orders/${orderId}/deliveries`).send(local)).body.data;
    expect((await browser.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: "Prueba de bloqueo" })).body.error.code).toBe("DELIVERY_ACTIVE");
    await browser.post(`/api/admin/deliveries/${delivery.id}/dispatch`).send({}).expect(200);
    await browser.post(`/api/admin/deliveries/${delivery.id}/complete`).send({}).expect(200);
    expect((await browser.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: "Prueba de bloqueo" })).body.error.code).toBe("ORDER_DELIVERED");

    const second = await stockOrder(browser, customerId, productId);
    await browser.post(`/api/admin/orders/${second}/cancel`).send({ reason: "El cliente ya no la quiere" }).expect(200);
    await seedRole("vendedor", ["orders:read", "orders:cancel"]);
    const { email } = await seedUser({ roleKey: "vendedor" });
    const seller = await client(app);
    await seller.login(email);
    await seller.post(`/api/admin/orders/${second}/cancellation/resolve`).send({ refundAmount: "", notes: "Sin pagos que resolver" }).expect(403);
  });

  it("lo encargado que llega para un pedido cancelado queda disponible en stock", async () => {
    const { browser, productId, customerId, proof } = await setup();
    const order = (await browser.post("/api/admin/orders").set("Idempotency-Key", key()).send({ customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data;
    await pay(browser, order.id, "500", proof);
    const supplierId = (await browser.post("/api/admin/suppliers").send({ tradeName: "Proveedor X" })).body.data.id;
    const purchase = (await browser.post("/api/admin/purchases").set("Idempotency-Key", key()).send({ supplierId, lines: [{ productId, quantity: 1, unitCost: "600", orderId: order.id, orderItemId: order.items[0].id }] })).body.data;
    await browser.post(`/api/admin/orders/${order.id}/cancel`).send({ reason: "El cliente ya no la quiere" }).expect(200);
    await browser.post(`/api/admin/purchases/${purchase.id}/receive`).set("Idempotency-Key", key()).send({ lines: [{ lineId: purchase.lines[0].id, quantity: 1 }] }).expect(200);
    expect(await InventoryModel.findOne({ productId }).lean()).toMatchObject({ available: 4, reserved: 0 });
  });
});
