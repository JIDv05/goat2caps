import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ExpenseModel, FinancialMovementModel } from "../src/models/index.js";
import { hondurasToday } from "../src/services/ledger.js";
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
const today = () => hondurasToday();

async function login() {
  const { email } = await seedUser();
  const browser = await client(app);
  await browser.login(email);
  return browser;
}

function addExpense(browser: Browser, body: Record<string, unknown>, idempotencyKey = key()) {
  return browser.post("/api/admin/expenses").set("Idempotency-Key", idempotencyKey)
    .send({ category: "Publicidad", description: "Anuncio en redes", amount: "350.50", spentAt: today(), method: "CASH", ...body });
}

describe("gastos", () => {
  it("registrar un gasto crea su egreso en el libro; un reintento no lo duplica", async () => {
    const browser = await login();
    const proof = (await browser.post("/api/admin/expenses/proofs").set("Content-Type", "application/octet-stream").send(PNG_BYTES)).body.data.id as string;
    const repeated = key();
    const created = await addExpense(browser, { proofFileIds: [proof] }, repeated);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ code: expect.stringMatching(/^GAS-\d{4}-\d{6}$/), amountCents: "35050", status: "ACTIVE", proofs: [{ fileId: proof }] });
    const retry = await addExpense(browser, { proofFileIds: [proof] }, repeated);
    expect(retry.body.data.id).toBe(created.body.data.id);
    expect(await ExpenseModel.countDocuments()).toBe(1);
    expect(await FinancialMovementModel.find().lean()).toEqual([expect.objectContaining({ type: "EXPENSE_OUT", direction: "OUT", amountCents: 35050n })]);
    await browser.get(created.body.data.proofs[0].url).expect(200);
    expect((await browser.get("/api/admin/expenses/categories")).body.data).toEqual(["Publicidad"]);
  });

  it("sin clave de operación o con monto inválido se rechaza", async () => {
    const browser = await login();
    expect((await browser.post("/api/admin/expenses").send({})).body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
    expect((await addExpense(browser, { amount: "0" })).status).toBe(400);
    expect((await addExpense(browser, { amount: "12.345" })).status).toBe(400);
  });

  it("anular un gasto agrega una anulación; el original se conserva y no se anula dos veces", async () => {
    const browser = await login();
    const id = (await addExpense(browser, {})).body.data.id as string;
    const voided = await browser.post(`/api/admin/expenses/${id}/void`).send({ reason: "Se registró por error" });
    expect(voided.body.data).toMatchObject({ status: "VOIDED", voidReason: "Se registró por error" });
    expect((await browser.post(`/api/admin/expenses/${id}/void`).send({ reason: "Otra vez por error" })).body.error.code).toBe("ALREADY_VOIDED");
    const movements = await FinancialMovementModel.find().sort({ createdAt: 1 }).lean();
    expect(movements.map((movement) => [movement.type, movement.direction])).toEqual([["EXPENSE_OUT", "OUT"], ["REVERSAL", "IN"]]);

    const summary = (await browser.get("/api/admin/finance/summary")).body.data;
    expect(summary).toMatchObject({ expensesOutCents: "0", netCents: "0", expensesByCategory: [] });
    const ledger = (await browser.get("/api/admin/finance/movements")).body.data;
    expect(ledger.items).toEqual(expect.arrayContaining([expect.objectContaining({ type: "EXPENSE_OUT", reversed: true }), expect.objectContaining({ type: "REVERSAL", reversed: false })]));
  });

  it("los filtros de fecha usan días de Honduras", async () => {
    const browser = await login();
    await addExpense(browser, { spentAt: "2026-01-31" });
    await addExpense(browser, { spentAt: "2026-02-01", category: "Transporte" });
    const january = (await browser.get("/api/admin/expenses?from=2026-01-01&to=2026-01-31")).body.data;
    expect(january.items.map((item: { spentAt: string }) => item.spentAt.slice(0, 10))).toEqual(["2026-01-31"]);
    const summary = (await browser.get("/api/admin/finance/summary?from=2026-02-01&to=2026-02-28")).body.data;
    expect(summary).toMatchObject({ expensesOutCents: "35050", expensesByCategory: [{ category: "Transporte", amountCents: "35050" }] });
  });
});

describe("pagos a proveedores, caja, dashboard y reportes", () => {
  async function scenario() {
    const browser = await login();
    const { brandId, categoryId } = await seedTaxonomy();
    const productId = (await browser.post("/api/admin/products").send({ name: "Snapback Lakers", brandId, categoryIds: [categoryId], price: "1000", onDemand: { enabled: true } })).body.data.id as string;
    await browser.post(`/api/admin/inventory/${productId}/entries`).set("Idempotency-Key", key()).send({ quantity: 3 }).expect(201);
    const customerId = (await browser.post("/api/admin/customers").send({ name: "Carlos Mejía", phone: "9876-5432", department: "Cortés" })).body.data.id as string;
    const supplierId = (await browser.post("/api/admin/suppliers").send({ tradeName: "Distribuidora Caps", defaultLeadTimeDays: 7 })).body.data.id as string;
    const proof = (await browser.post("/api/admin/payments/proofs").set("Content-Type", "application/octet-stream").send(PNG_BYTES)).body.data.id as string;
    return { browser, productId, customerId, supplierId, proof };
  }

  async function pay(browser: Browser, orderId: string, amount: string, proof: string) {
    const payment = await browser.post(`/api/admin/orders/${orderId}/payments`).set("Idempotency-Key", key())
      .send({ amount, method: "BANK_TRANSFER", paidAt: today(), bankReference: randomUUID().slice(0, 10), proofFileIds: [proof] });
    await browser.post(`/api/admin/payments/${payment.body.data.id}/verify`).send({}).expect(200);
  }

  it("el pago al proveedor no supera el costo, entra al libro y se puede anular", async () => {
    const { browser, productId, customerId, supplierId, proof } = await scenario();
    const order = (await browser.post("/api/admin/orders").set("Idempotency-Key", key()).send({ customerId, items: [{ productId, quantity: 1, fulfillment: "ON_DEMAND" }] })).body.data;
    await pay(browser, order.id, "500", proof);
    const purchase = (await browser.post("/api/admin/purchases").set("Idempotency-Key", key())
      .send({ supplierId, lines: [{ productId, quantity: 1, unitCost: "650", orderId: order.id, orderItemId: order.items[0].id }] })).body.data;

    const pagar = (amount: string, idempotencyKey = key()) => browser.post(`/api/admin/purchases/${purchase.id}/supplier-payments`).set("Idempotency-Key", idempotencyKey)
      .send({ amount, paidAt: today(), method: "BANK_TRANSFER", reference: "TRF-1" });
    const tooMuch = await pagar("650.01");
    expect(tooMuch.body.error.code).toBe("AMOUNT_EXCEEDS_PAYABLE");
    const repeated = key();
    const first = await pagar("400", repeated);
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ supplierPaidCents: "40000", supplierPayments: [{ amountCents: "40000", status: "ACTIVE" }] });
    expect((await pagar("400", repeated)).body.data.supplierPayments).toHaveLength(1);
    expect((await pagar("250.01")).body.error.code).toBe("AMOUNT_EXCEEDS_PAYABLE");

    let summary = (await browser.get("/api/admin/finance/summary")).body.data;
    expect(summary).toMatchObject({
      customerPaymentsInCents: "50000", supplierPaymentsOutCents: "40000", netCents: "10000",
      outstanding: { customerBalancesCents: "50000", pendingVerificationCents: "0", supplierPayablesCents: "25000" }
    });

    const paymentId = first.body.data.supplierPayments[0].id as string;
    const voided = await browser.post(`/api/admin/purchases/${purchase.id}/supplier-payments/${paymentId}/void`).send({ reason: "Transferencia rebotada" });
    expect(voided.body.data).toMatchObject({ supplierPaidCents: "0", supplierPayments: [{ status: "VOIDED" }] });
    summary = (await browser.get("/api/admin/finance/summary")).body.data;
    expect(summary).toMatchObject({ supplierPaymentsOutCents: "0", outstanding: { supplierPayablesCents: "65000" } });
  });

  it("dashboard y reporte de ventas reflejan entregas, cobros, stock y pedidos", async () => {
    const { browser, productId, customerId, proof } = await scenario();
    const delivered = (await browser.post("/api/admin/orders").set("Idempotency-Key", key()).send({ customerId, items: [{ productId, quantity: 1, fulfillment: "STOCK" }] })).body.data.id as string;
    await pay(browser, delivered, "1000", proof);
    const deliveryId = (await browser.post(`/api/admin/orders/${delivered}/deliveries`)
      .send({ type: "LOCAL", recipientName: "Carlos Mejía", recipientPhone: "9876-5432", meetingPoint: "Mall Multiplaza" })).body.data.id as string;
    await browser.post(`/api/admin/deliveries/${deliveryId}/dispatch`).send({}).expect(200);
    await browser.post(`/api/admin/deliveries/${deliveryId}/complete`).send({}).expect(200);
    await browser.post("/api/admin/orders").set("Idempotency-Key", key()).send({ customerId, items: [{ productId, quantity: 2, fulfillment: "ON_DEMAND" }] }).expect(201);

    const dashboard = (await browser.get("/api/admin/dashboard")).body.data;
    expect(dashboard).toMatchObject({
      today: { date: today(), verifiedIncomeCents: "100000", deliveredOrders: 1, deliveredAmountCents: "100000", newOrders: 2 },
      month: { verifiedIncomeCents: "100000", depositsVerifiedCents: "100000", deliveredOrders: 1, cancellations: 0 },
      orders: { awaitingDeposit: 1, withOnDemand: 1 },
      money: { customerBalancesCents: "200000", paymentsToVerify: 0 },
      inventory: { productsInStock: 1, unitsAvailable: 2, unitsReserved: 0 },
      topDelivered: [{ productId, quantity: 1 }],
      topRequested: [{ productId, quantity: 3 }]
    });

    const report = (await browser.get("/api/admin/reports/sales")).body.data;
    expect(report).toMatchObject({
      deliveredOrders: 1, deliveredAmountCents: "100000", registeredOrders: 2, cancelledOrders: 0, verifiedIncomeCents: "100000",
      byProduct: [{ productId, delivered: 1, requested: 3, deliveredAmountCents: "100000" }],
      byDepartment: [{ department: "Cortés", deliveredOrders: 1 }]
    });
    const empty = (await browser.get("/api/admin/reports/sales?from=2025-01-01&to=2025-01-31")).body.data;
    expect(empty).toMatchObject({ deliveredOrders: 0, byProduct: [], byDepartment: [] });
    expect((await browser.get("/api/admin/reports/sales?from=2026-13-01")).status).toBe(400);
  });

  it("sin permiso de finanzas no se ve la caja", async () => {
    await seedRole("solo-pedidos", ["orders:read"]);
    const { email } = await seedUser({ roleKey: "solo-pedidos", email: "pedidos@goat2caps.local" });
    const browser = await client(app);
    await browser.login(email);
    expect((await browser.get("/api/admin/finance/summary")).status).toBe(403);
    expect((await browser.get("/api/admin/dashboard")).status).toBe(403);
    expect((await browser.get("/api/admin/expenses")).status).toBe(403);
  });
});
