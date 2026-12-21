import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Express, Router } from "express";
import { createApp } from "../src/app.js";
import { PERMISSION_GUARD } from "../src/middleware/require-permission.js";
import { adminModules } from "../src/modules/admin.js";
import { startTestDatabase } from "./support/database.js";
import { client, seedRole, seedUser } from "./support/http.js";

interface Layer {
  route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: unknown }> };
  handle: unknown;
}

const guardOf = (handler: unknown): string[] | undefined =>
  (handler as Record<symbol, string[] | undefined>)[PERMISSION_GUARD];

/** Recorre un router de módulo: rutas y si tienen un guardián de permiso (en el router o en la ruta). */
function routesOf(router: Router): Array<{ method: string; path: string; guarded: boolean }> {
  const stack = (router as unknown as { stack: Layer[] }).stack;
  let routerGuard = false;
  const routes: Array<{ method: string; path: string; guarded: boolean }> = [];
  for (const layer of stack) {
    if (!layer.route) {
      if (guardOf(layer.handle)) routerGuard = true;
      continue;
    }
    const routeGuard = layer.route.stack.some((item) => guardOf(item.handle));
    for (const method of Object.keys(layer.route.methods)) {
      routes.push({ method, path: layer.route.path, guarded: routerGuard || routeGuard });
    }
  }
  return routes;
}

const allRoutes = adminModules().flatMap((module) =>
  routesOf(module.router).map((route) => ({ ...route, path: `/api/admin${module.path}${route.path === "/" ? "" : route.path}` }))
);

let database: Awaited<ReturnType<typeof startTestDatabase>>;
let app: Express;

beforeAll(async () => {
  database = await startTestDatabase();
  app = createApp(database.environment);
});
afterAll(async () => {
  await database.stop();
});

describe("toda ruta administrativa exige un permiso (ADR-06)", () => {
  it("hay rutas registradas", () => {
    expect(allRoutes.length).toBeGreaterThan(5);
  });

  it.each(allRoutes.map((route) => [`${route.method.toUpperCase()} ${route.path}`, route] as const))(
    "%s declara permiso",
    (_label, route) => {
      expect(route.guarded).toBe(true);
    }
  );

  it("sin sesión todas responden 401 y un rol sin permisos recibe 403", async () => {
    await seedRole("sin-permisos", []);
    const { email } = await seedUser({ roleKey: "sin-permisos" });
    const anonymous = await client(app);
    const limited = await client(app);
    expect((await limited.login(email)).status).toBe(200);

    for (const route of allRoutes) {
      const path = route.path.replace(/:[a-zA-Z]+/g, "0123456789abcdef01234567");
      const method = route.method as "get" | "post" | "patch" | "put" | "delete";
      const anonymousResponse = method === "get" ? await anonymous.get(path) : await anonymous[method](path).send({});
      expect(anonymousResponse.status, `${route.method} ${route.path}`).toBe(401);
      const limitedResponse = method === "get" ? await limited.get(path) : await limited[method](path).send({});
      expect(limitedResponse.status, `${route.method} ${route.path}`).toBe(403);
      expect(limitedResponse.body.error.code).toBe("FORBIDDEN");
    }
  });
});
