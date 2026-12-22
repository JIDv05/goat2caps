import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { AuditLogModel, CustomerModel } from "../src/models/index.js";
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

describe("proveedores", () => {
  it("crea un proveedor con código, normaliza teléfonos y lo audita", async () => {
    const browser = await adminClient();
    const response = await browser.post("/api/admin/suppliers").send({
      tradeName: "Distribuidora Caps HN", contactName: "Luis", phone: "2222-3333", whatsapp: "9999-0000", defaultLeadTimeDays: 7
    });
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ code: "PRV-000001", phone: "50422223333", whatsapp: "50499990000", active: true });
    expect(await AuditLogModel.countDocuments({ action: "supplier.created" })).toBe(1);
  });

  it("no repite el nombre, se desactiva (no se borra) y se busca sin tildes", async () => {
    const browser = await adminClient();
    const created = await browser.post("/api/admin/suppliers").send({ tradeName: "Importadora Peña" });
    expect((await browser.post("/api/admin/suppliers").send({ tradeName: "IMPORTADORA PENA" })).body.error.code).toBe("DUPLICATE_NAME");
    await browser.patch(`/api/admin/suppliers/${created.body.data.id}`).send({ active: false }).expect(200);
    const found = await browser.get("/api/admin/suppliers?q=pena").expect(200);
    expect(found.body.data.items[0]).toMatchObject({ tradeName: "Importadora Peña", active: false });
    expect((await browser.get("/api/admin/suppliers?active=true")).body.data.total).toBe(0);
  });

  it("rechaza teléfonos inválidos", async () => {
    const browser = await adminClient();
    expect((await browser.post("/api/admin/suppliers").send({ tradeName: "X proveedor", phone: "123" })).status).toBe(400);
  });
});

describe("clientes", () => {
  it("registra un cliente (sin cuenta pública) con departamento de Honduras", async () => {
    const browser = await adminClient();
    const response = await browser.post("/api/admin/customers").send({
      name: "Carlos Mejía", phone: "9876-5432", department: "Cortés", municipality: "San Pedro Sula", address: "Col. Trejo"
    });
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ code: "CLI-000001", phone: "50498765432", whatsapp: null, department: "Cortés" });
    expect((await browser.post("/api/admin/customers").send({ name: "Otro", phone: "9876-5431", department: "Narnia" })).status).toBe(400);
  });

  it("un teléfono repetido pide confirmación y muestra a quién pertenece", async () => {
    const browser = await adminClient();
    await browser.post("/api/admin/customers").send({ name: "Ana Ruiz", phone: "9999-1111" }).expect(201);
    const duplicate = await browser.post("/api/admin/customers").send({ name: "Ana R.", phone: "+504 9999 1111" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatchObject({ code: "DUPLICATE_PHONE", details: { code: "CLI-000001", name: "Ana Ruiz" } });
    await browser.post("/api/admin/customers").send({ name: "Ana R.", phone: "+504 9999 1111", confirmDuplicatePhone: true }).expect(201);
    expect(await CustomerModel.countDocuments({ phone: "50499991111" })).toBe(2);
  });

  it("se busca por nombre sin tildes o por número escrito de cualquier forma", async () => {
    const browser = await adminClient();
    await browser.post("/api/admin/customers").send({ name: "José Ramírez", phone: "3311-2244", department: "Francisco Morazán" }).expect(201);
    expect((await browser.get("/api/admin/customers?q=jose%20ramirez")).body.data.total).toBe(1);
    expect((await browser.get("/api/admin/customers?q=3311-22")).body.data.total).toBe(1);
    expect((await browser.get("/api/admin/customers?department=Cort%C3%A9s")).body.data.total).toBe(0);
  });

  it("editar deja auditoría con antes y después; los datos de clientes requieren permiso", async () => {
    const browser = await adminClient();
    const created = await browser.post("/api/admin/customers").send({ name: "Luis Paz", phone: "9512-3456" });
    await browser.patch(`/api/admin/customers/${created.body.data.id}`).send({ address: "Barrio Abajo" }).expect(200);
    const audit = await AuditLogModel.findOne({ action: "customer.updated" }).lean();
    expect(audit?.before).toMatchObject({ address: "" });
    expect(audit?.after).toMatchObject({ address: "Barrio Abajo" });

    await seedRole("catalogo", ["catalog:read"]);
    const { email } = await seedUser({ roleKey: "catalogo" });
    const other = await client(app);
    await other.login(email);
    await other.get("/api/admin/customers").expect(403);
  });
});
