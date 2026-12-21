import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, clearCsrfToken, http, UNAUTHORIZED_EVENT } from "../src/lib/api-client.js";
import { fakeApi } from "./fake-api.js";

beforeEach(() => clearCsrfToken());

describe("cliente de la API", () => {
  it("pide el token CSRF y lo envía en escrituras, con cookies", async () => {
    const { calls } = fakeApi({
      "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "tok", headerName: "X-CSRF-Token" } } }),
      "POST /api/admin/roles": () => ({ status: 201, body: { data: { id: "1" } } })
    });
    await expect(http.post("/api/admin/roles", { key: "x" })).resolves.toEqual({ id: "1" });
    const write = calls.find((call) => call.method === "POST");
    expect((write?.init?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("tok");
    expect(write?.init?.credentials).toBe("include");
  });

  it("convierte errores en ApiError con el mensaje del servidor", async () => {
    fakeApi({ "GET /api/admin/users": () => ({ status: 403, body: { error: { code: "FORBIDDEN", message: "No tienes permiso" } } }) });
    await expect(http.get("/api/admin/users")).rejects.toMatchObject({ code: "FORBIDDEN", message: "No tienes permiso" });
  });

  it("un 401 avisa a la aplicación para volver al login", async () => {
    fakeApi({ "GET /api/admin/users": () => ({ status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Inicia sesión" } } }) });
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await expect(http.get("/api/admin/users")).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});
