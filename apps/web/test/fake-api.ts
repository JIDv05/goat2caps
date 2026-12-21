import { vi } from "vitest";

type Handler = (init: RequestInit | undefined) => { status: number; body?: unknown };

/** Sustituye fetch por respuestas declaradas por "MÉTODO ruta". */
export function fakeApi(routes: Record<string, Handler>) {
  const calls: Array<{ method: string; path: string; init: RequestInit | undefined }> = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    calls.push({ method, path: url.pathname, init });
    const handler = routes[`${method} ${url.pathname}`];
    const result = handler ? handler(init) : { status: 404, body: { error: { code: "NOT_FOUND", message: "No existe" } } };
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { "Content-Type": "application/json" }
    });
  });
  return { calls, spy };
}

export const adminUser = {
  id: "u1", name: "Dueño Prueba", email: "dueno@goat2caps.test",
  role: { id: "r1", key: "admin", name: "Administrador" },
  permissions: ["users:manage", "roles:manage", "audit:read", "settings:manage"],
  mustChangePassword: false
};
