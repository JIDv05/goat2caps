import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { AuditLogModel, SettingModel } from "../src/models/index.js";
import { sanitizeAuditValue, SYSTEM_ACTOR, writeAudit } from "../src/services/audit.js";
import { createInitialAdmin, resetAdminPassword } from "../src/services/bootstrap.js";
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

async function adminClient() {
  const { email } = await seedUser();
  const browser = await client(app);
  await browser.login(email);
  return browser;
}

describe("configuración", () => {
  it("cada cambio crea una versión nueva; el WhatsApp se normaliza y se expone en la API pública", async () => {
    const browser = await adminClient();
    const updated = await browser.put("/api/admin/settings").send({ whatsappNumber: "9999-8888", contact: { instagram: "@goat2caps" } });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ version: 2, whatsappNumber: "50499998888", onDemandDepositBps: 5000 });
    expect(await SettingModel.countDocuments()).toBe(2);

    const publicResponse = await browser.get("/api/public/settings").expect(200);
    expect(publicResponse.body.data).toEqual({
      whatsappNumber: "50499998888", contact: { instagram: "@goat2caps" }, defaultLeadTimeDays: 7
    });
    const audit = await AuditLogModel.findOne({ action: "settings.updated" }).lean();
    expect(audit?.before).toMatchObject({ version: 1, whatsappNumber: null });
  });

  it("rechaza un WhatsApp inválido y no permite editar el porcentaje de adelanto", async () => {
    const browser = await adminClient();
    expect((await browser.put("/api/admin/settings").send({ whatsappNumber: "123" })).status).toBe(400);
    expect((await browser.put("/api/admin/settings").send({ onDemandDepositBps: 3000 })).status).toBe(400);
  });
});

describe("auditoría", () => {
  it("es de solo inserción", async () => {
    await writeAudit(SYSTEM_ACTOR, { action: "test.created", entity: "test" });
    await expect(AuditLogModel.updateOne({}, { $set: { action: "test.changed" } })).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.deleteMany({})).rejects.toThrow(/append-only/);
    const entry = await AuditLogModel.findOne();
    entry!.action = "test.changed";
    await expect(entry!.save()).rejects.toThrow(/append-only/);
  });

  it("elimina campos secretos, también anidados", () => {
    expect(sanitizeAuditValue({ name: "a", passwordHash: "x", nested: { csrfToken: "y", ok: 1 } }))
      .toEqual({ name: "a", nested: { ok: 1 } });
  });

  it("se consulta con filtros y muestra el nombre del actor", async () => {
    const browser = await adminClient();
    await browser.put("/api/admin/settings").send({ defaultLeadTimeDays: 10 }).expect(200);
    const response = await browser.get("/api/admin/audit?action=settings.updated").expect(200);
    expect(response.body.data.total).toBe(1);
    expect(response.body.data.items[0].actor.name).toMatch(/Usuario/);
    expect(response.body.data.items[0].requestId).toMatch(/[0-9a-f-]{36}/);
  });
});

describe("scripts de inicialización", () => {
  it("create-admin solo funciona una vez", async () => {
    await createInitialAdmin({ name: "Dueño", email: "dueno@goat2caps.test", password: "Clave-Del-Dueño-1" });
    await expect(createInitialAdmin({ name: "Otro", email: "otro@goat2caps.test", password: "Clave-Del-Otro-12" }))
      .rejects.toMatchObject({ code: "ADMIN_EXISTS" });
    const browser = await client(app);
    expect((await browser.login("dueno@goat2caps.test", "Clave-Del-Dueño-1")).status).toBe(200);
  });

  it("reset-admin asigna contraseña temporal y cierra sesiones", async () => {
    await createInitialAdmin({ name: "Dueño", email: "dueno@goat2caps.test", password: "Clave-Del-Dueño-1" });
    const browser = await client(app);
    await browser.login("dueno@goat2caps.test", "Clave-Del-Dueño-1");
    await resetAdminPassword({ email: "dueno@goat2caps.test", temporaryPassword: "Temporal-Reset-99" });
    await browser.get("/api/auth/me").expect(401);
    const again = await client(app);
    const login = await again.login("dueno@goat2caps.test", "Temporal-Reset-99");
    expect(login.body.data.user.mustChangePassword).toBe(true);
  });
});
