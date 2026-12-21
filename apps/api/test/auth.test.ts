import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { AuditLogModel, SessionModel } from "../src/models/index.js";
import { startTestDatabase } from "./support/database.js";
import { client, ORIGIN, PASSWORD, seedUser } from "./support/http.js";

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

describe("autenticación y sesiones", () => {
  it("health responde ok con la base conectada y añade cabeceras de seguridad", async () => {
    const { agent } = await client(app);
    const response = await agent.get("/health").expect(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("el login exige CSRF y un origen permitido", async () => {
    const { email } = await seedUser();
    const { agent } = await client(app);
    await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD }).expect(403);
    await agent.post("/api/auth/login").set("Origin", "https://malicioso.example").send({ email, password: PASSWORD }).expect(403);
  });

  it("inicia sesión, guarda solo el hash del token y devuelve permisos del rol", async () => {
    const { email } = await seedUser();
    const browser = await client(app);
    const response = await browser.login(email);
    expect(response.status).toBe(200);
    expect(response.body.data.user.role.key).toBe("admin");
    expect(response.body.data.user.permissions).toContain("payments:verify");
    const cookies = String(response.headers["set-cookie"]);
    expect(cookies).toContain("HttpOnly");
    const rawToken = /goat2caps_session=([^;]+)/.exec(cookies)?.[1];
    const stored = await SessionModel.findOne().select("+tokenHash").lean();
    expect(stored?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored?.tokenHash).not.toBe(rawToken);
    await browser.get("/api/auth/me").expect(200);
  });

  it("credenciales incorrectas: 401 genérico y auditoría sin la contraseña", async () => {
    const { email } = await seedUser();
    const browser = await client(app);
    const wrong = await browser.login(email, "otra-contraseña-123");
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
    const unknown = await browser.login("nadie@goat2caps.test");
    expect(unknown.body.error.code).toBe("INVALID_CREDENTIALS");
    const audit = await AuditLogModel.find({ action: "auth.login_failed" }).lean();
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit)).not.toContain("otra-contraseña");
  });

  it("bloquea temporalmente tras demasiados intentos", async () => {
    const { email } = await seedUser();
    const browser = await client(app);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await browser.login(email, "incorrecta-123456")).status).toBe(401);
    }
    const blocked = await browser.login(email);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("LOGIN_TEMPORARILY_BLOCKED");
  });

  it("un usuario inactivo no entra", async () => {
    const { email } = await seedUser({ active: false });
    expect((await (await client(app)).login(email)).status).toBe(401);
  });

  it("con contraseña temporal solo puede cambiarla; al cambiarla se cierran las demás sesiones", async () => {
    const { email } = await seedUser({ mustChangePassword: true });
    const first = await client(app);
    const second = await client(app);
    await first.login(email);
    await second.login(email);
    const blocked = await first.get("/api/admin/users");
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");

    const changed = await first.post("/api/auth/change-password").send({ currentPassword: PASSWORD, newPassword: "Nueva-Clave-Segura-456" });
    expect(changed.status).toBe(200);
    first.setCsrf(changed.body.data.csrfToken);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
    await first.get("/api/admin/users").expect(200);
    await second.get("/api/auth/me").expect(401);
    expect(await SessionModel.countDocuments()).toBe(1);
  });

  it("logout elimina la sesión", async () => {
    const { email } = await seedUser();
    const browser = await client(app);
    await browser.login(email);
    await browser.post("/api/auth/logout").expect(204);
    await browser.get("/api/auth/me").expect(401);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it("una sesión vencida por inactividad se rechaza y se elimina", async () => {
    const { email } = await seedUser();
    const browser = await client(app);
    await browser.login(email);
    await SessionModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await browser.get("/api/auth/me").expect(401);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it("escrituras administrativas sin CSRF se rechazan aunque haya sesión", async () => {
    const { email } = await seedUser();
    const browser = await client(app);
    await browser.login(email);
    const response = await browser.agent.post("/api/admin/roles").set("Origin", ORIGIN)
      .send({ key: "ventas", name: "Ventas", permissions: [] });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_REJECTED");
  });
});
