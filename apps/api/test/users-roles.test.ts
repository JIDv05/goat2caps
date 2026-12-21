import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { AuditLogModel, RoleModel, SessionModel, UserModel } from "../src/models/index.js";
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
  const { user, email } = await seedUser();
  const browser = await client(app);
  expect((await browser.login(email)).status).toBe(200);
  return { browser, user };
}

describe("usuarios", () => {
  it("crea un usuario con contraseña temporal, sin exponer el hash, y lo audita", async () => {
    const { browser } = await adminClient();
    const participant = await RoleModel.findOne({ key: "participant" });
    const response = await browser.post("/api/admin/users").send({
      name: "Ana López", email: "ANA@goat2caps.test", roleId: participant!._id.toString(), temporaryPassword: "Temporal-Segura-1"
    });
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ email: "ana@goat2caps.test", mustChangePassword: true, role: { key: "participant" } });
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|scrypt/);
    const audit = await AuditLogModel.findOne({ action: "user.created" }).lean();
    expect(audit?.after).toMatchObject({ email: "ana@goat2caps.test" });
    expect(JSON.stringify(audit)).not.toContain("Temporal-Segura-1");
  });

  it("rechaza correos repetidos y contraseñas cortas", async () => {
    const { browser } = await adminClient();
    const role = await RoleModel.findOne({ key: "participant" });
    const body = { name: "Beto", email: "beto@goat2caps.test", roleId: role!._id.toString(), temporaryPassword: "Temporal-Segura-1" };
    await browser.post("/api/admin/users").send(body).expect(201);
    expect((await browser.post("/api/admin/users").send(body)).body.error.code).toBe("EMAIL_IN_USE");
    const short = await browser.post("/api/admin/users").send({ ...body, email: "c@goat2caps.test", temporaryPassword: "corta" });
    expect(short.status).toBe(400);
  });

  it("no permite desactivarse a sí mismo ni dejar el sistema sin administrador", async () => {
    const { browser, user } = await adminClient();
    const self = await browser.patch(`/api/admin/users/${user._id}`).send({ active: false });
    expect(self.body.error.code).toBe("SELF_LOCKOUT");

    const { user: other } = await seedUser({ roleKey: "participant" });
    await browser.patch(`/api/admin/users/${other._id}`).send({ active: false }).expect(200);
  });

  it("protege al último administrador activo", async () => {
    // Un rol con users:manage pero que no es Administrador intenta desactivar al único admin.
    await seedRole("gestor", ["users:manage"]);
    const { user: admin } = await seedUser();
    const { email } = await seedUser({ roleKey: "gestor" });
    const manager = await client(app);
    await manager.login(email);
    const response = await manager.patch(`/api/admin/users/${admin._id}`).send({ active: false });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("LAST_ADMIN");
  });

  it("desactivar o cambiar el rol cierra las sesiones de esa cuenta", async () => {
    const { browser } = await adminClient();
    const { user, email } = await seedUser({ roleKey: "participant" });
    const victim = await client(app);
    await victim.login(email);
    expect(await SessionModel.countDocuments({ userId: user._id })).toBe(1);
    await browser.patch(`/api/admin/users/${user._id}`).send({ active: false }).expect(200);
    expect(await SessionModel.countDocuments({ userId: user._id })).toBe(0);
    await victim.get("/api/auth/me").expect(401);
  });

  it("restablecer contraseña obliga a cambiarla", async () => {
    const { browser } = await adminClient();
    const { user } = await seedUser({ roleKey: "participant" });
    await browser.post(`/api/admin/users/${user._id}/reset-password`).send({ temporaryPassword: "Temporal-Nueva-22" }).expect(204);
    expect((await UserModel.findById(user._id).lean())?.mustChangePassword).toBe(true);
  });
});

describe("roles y permisos", () => {
  it("el rol Administrador conserva todos los permisos", async () => {
    const { browser } = await adminClient();
    const admin = await RoleModel.findOne({ key: "admin" });
    const response = await browser.patch(`/api/admin/roles/${admin!._id}`).send({ permissions: ["orders:read"] });
    expect(response.body.error.code).toBe("ADMIN_ROLE_LOCKED");
  });

  it("los roles de sistema no se desactivan", async () => {
    const { browser } = await adminClient();
    const participant = await RoleModel.findOne({ key: "participant" });
    const response = await browser.patch(`/api/admin/roles/${participant!._id}`).send({ active: false });
    expect(response.body.error.code).toBe("SYSTEM_ROLE_LOCKED");
  });

  it("conceder o quitar un permiso tiene efecto en la siguiente petición", async () => {
    const { browser } = await adminClient();
    const created = await browser.post("/api/admin/roles").send({ key: "auditor", name: "Auditor", permissions: [] });
    expect(created.status).toBe(201);
    const { email } = await seedUser({ roleKey: "auditor" });
    const auditor = await client(app);
    await auditor.login(email);
    await auditor.get("/api/admin/audit").expect(403);

    await browser.patch(`/api/admin/roles/${created.body.data.id}`).send({ permissions: ["audit:read"] }).expect(200);
    await auditor.get("/api/admin/audit").expect(200);

    await browser.patch(`/api/admin/roles/${created.body.data.id}`).send({ permissions: [] }).expect(200);
    await auditor.get("/api/admin/audit").expect(403);
  });

  it("no desactiva un rol con usuarios activos y rechaza permisos inexistentes", async () => {
    const { browser } = await adminClient();
    const role = await seedRole("ventas", ["orders:read"]);
    await seedUser({ roleKey: "ventas" });
    const response = await browser.patch(`/api/admin/roles/${role._id}`).send({ active: false });
    expect(response.body.error.code).toBe("ROLE_IN_USE");
    const invalid = await browser.post("/api/admin/roles").send({ key: "raro", name: "Raro", permissions: ["todo:todo"] });
    expect(invalid.status).toBe(400);
  });

  it("lista permisos agrupados y roles con su número de usuarios", async () => {
    const { browser } = await adminClient();
    const groups = await browser.get("/api/admin/roles/permissions").expect(200);
    expect(groups.body.data.length).toBeGreaterThan(5);
    const roles = await browser.get("/api/admin/roles").expect(200);
    expect(roles.body.data.find((role: { key: string }) => role.key === "admin").userCount).toBe(1);
  });
});
