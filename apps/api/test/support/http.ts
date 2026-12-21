import request from "supertest";
import type { Express } from "express";
import { SYSTEM_ROLE_KEYS, type Permission } from "@goat2caps/shared";
import { RoleModel, UserModel } from "../../src/models/index.js";
import { hashPassword } from "../../src/security/password.js";

export const ORIGIN = "http://localhost:5173";
export const PASSWORD = "Contraseña-Segura-123";

/** Cliente con cookies y CSRF: imita al navegador del panel. */
export async function client(app: Express) {
  const agent = request.agent(app);
  const csrfResponse = await agent.get("/api/auth/csrf").expect(200);
  let csrfToken: string = csrfResponse.body.data.csrfToken;
  const header = csrfResponse.body.data.headerName as string;
  const write = (method: "post" | "patch" | "put" | "delete", path: string) =>
    agent[method](path).set("Origin", ORIGIN).set(header, csrfToken);
  return {
    agent,
    get: (path: string) => agent.get(path),
    post: (path: string) => write("post", path),
    patch: (path: string) => write("patch", path),
    put: (path: string) => write("put", path),
    delete: (path: string) => write("delete", path),
    setCsrf(token: string) {
      csrfToken = token;
    },
    async login(email: string, password = PASSWORD) {
      const response = await write("post", "/api/auth/login").send({ email, password });
      if (response.status === 200) csrfToken = response.body.data.csrfToken;
      return response;
    }
  };
}

let sequence = 0;

/** Crea un usuario directamente en la base (no pasa por la API). */
export async function seedUser(options: { roleKey?: string; mustChangePassword?: boolean; active?: boolean; email?: string } = {}) {
  sequence += 1;
  const role = await RoleModel.findOne({ key: options.roleKey ?? SYSTEM_ROLE_KEYS.ADMIN });
  if (!role) throw new Error("Role not found");
  const email = options.email ?? `usuario${sequence}@goat2caps.test`;
  const user = await UserModel.create({
    name: `Usuario ${sequence}`,
    email,
    passwordHash: await hashPassword(PASSWORD),
    roleId: role._id,
    active: options.active ?? true,
    mustChangePassword: options.mustChangePassword ?? false
  });
  return { user, email };
}

export async function seedRole(key: string, permissions: Permission[]) {
  return RoleModel.create({ key, name: `Rol ${key}`, permissions, system: false, active: true });
}
