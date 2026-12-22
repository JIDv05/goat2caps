import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { AuthProvider } from "../src/lib/auth.js";
import { routes } from "../src/router.js";
import { adminUser, fakeApi } from "./fake-api.js";

const user = { ...adminUser, permissions: [...adminUser.permissions, "customers:read", "customers:write"] };

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><AuthProvider><RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} /></AuthProvider></QueryClientProvider>);
}

describe("clientes", () => {
  it("si el teléfono ya existe, muestra a quién pertenece y permite confirmar", async () => {
    const posts: Array<Record<string, unknown>> = [];
    fakeApi({
      "GET /api/auth/me": () => ({ status: 200, body: { data: { user, csrfToken: "t" } } }),
      "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "t", headerName: "X-CSRF-Token" } } }),
      "GET /api/admin/customers": () => ({ status: 200, body: { data: { items: [], page: 1, limit: 50, total: 0 } } }),
      "POST /api/admin/customers": (init) => {
        const body = JSON.parse(String(init?.body));
        posts.push(body);
        return body.confirmDuplicatePhone
          ? { status: 201, body: { data: { id: "c2" } } }
          : { status: 409, body: { error: { code: "DUPLICATE_PHONE", message: "Duplicado", details: { name: "Ana Ruiz", code: "CLI-000001" } } } };
      }
    });
    renderAt("/admin/clientes");
    const actor = userEvent.setup();
    await actor.click(await screen.findByRole("button", { name: "Nuevo cliente" }));
    await actor.type(screen.getByLabelText("Nombre"), "Ana R.");
    await actor.type(screen.getByLabelText("Teléfono"), "9999-1111");
    await actor.click(screen.getByRole("button", { name: "Crear cliente" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Ana Ruiz");
    await actor.click(screen.getByRole("button", { name: "Sí, registrar de todos modos" }));
    await screen.findByRole("button", { name: "Nuevo cliente" });
    expect(posts).toHaveLength(2);
    expect(posts[1]).toMatchObject({ name: "Ana R.", phone: "9999-1111", confirmDuplicatePhone: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
