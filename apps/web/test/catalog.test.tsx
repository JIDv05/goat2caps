import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { AuthProvider } from "../src/lib/auth.js";
import { routes } from "../src/router.js";
import { adminUser, fakeApi } from "./fake-api.js";

const catalogUser = { ...adminUser, permissions: [...adminUser.permissions, "catalog:read", "catalog:write", "inventory:read", "inventory:adjust"] };
const me = { "GET /api/auth/me": () => ({ status: 200, body: { data: { user: catalogUser, csrfToken: "t" } } }) };
const brand = { id: "b1", name: "New Era", slug: "new-era", description: "", imageFileId: null, sortOrder: 0, active: true, productCount: 1 };
const category = { id: "c1", name: "Snapback", slug: "snapback", description: "", imageFileId: null, sortOrder: 0, active: true, productCount: 1 };
const product = {
  id: "p1", code: "PRD-000001", slug: "59fifty", name: "59FIFTY Yankees", description: "",
  brand: { id: "b1", name: "New Era" }, categories: [{ id: "c1", name: "Snapback" }], priceCents: "120000",
  photos: [], attributes: {}, onDemand: { enabled: true, leadTimeDays: null, effectiveLeadTimeDays: 7, referenceCostCents: null },
  stock: { available: 0, reserved: 0, onHand: 0 }, availability: "ON_DEMAND", published: true, featured: false, active: true,
  createdAt: "2026-12-22T00:00:00Z", updatedAt: "2026-12-22T00:00:00Z"
};

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<QueryClientProvider client={queryClient}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return router;
}

describe("catálogo en el panel", () => {
  it("lista productos con precio en lempiras y disponibilidad bajo pedido", async () => {
    fakeApi({
      ...me,
      "GET /api/admin/products": () => ({ status: 200, body: { data: { items: [product], page: 1, limit: 24, total: 1 } } }),
      "GET /api/admin/brands": () => ({ status: 200, body: { data: [brand] } }),
      "GET /api/admin/categories": () => ({ status: 200, body: { data: [category] } })
    });
    renderAt("/admin/productos");
    const card = await screen.findByRole("link", { name: /59FIFTY Yankees/ });
    expect(within(card).getByText("L 1,200.00")).toBeTruthy();
    expect(within(card).getByText("Bajo pedido · ~7 días")).toBeTruthy();
  });

  it("al crear un producto envía el precio como texto y las categorías elegidas", async () => {
    const { calls } = fakeApi({
      ...me,
      "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "t", headerName: "X-CSRF-Token" } } }),
      "GET /api/admin/brands": () => ({ status: 200, body: { data: [brand] } }),
      "GET /api/admin/categories": () => ({ status: 200, body: { data: [category] } }),
      "GET /api/admin/settings": () => ({ status: 200, body: { data: { defaultLeadTimeDays: 7 } } }),
      "POST /api/admin/products": () => ({ status: 201, body: { data: product } }),
      "GET /api/admin/products/p1": () => ({ status: 200, body: { data: product } })
    });
    renderAt("/admin/productos/nuevo");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Nombre"), "59FIFTY Yankees");
    await user.type(screen.getByLabelText("Precio de venta (L)"), "1,200.00");
    await user.selectOptions(await screen.findByLabelText("Marca"), "b1");
    await user.click(await screen.findByText("Snapback"));
    await user.click(screen.getByRole("button", { name: "Crear producto" }));
    await screen.findByText(/Producto creado/);
    const body = JSON.parse(String(calls.find((call) => call.method === "POST" && call.path === "/api/admin/products")?.init?.body));
    expect(body).toMatchObject({ name: "59FIFTY Yankees", price: "1,200.00", brandId: "b1", categoryIds: ["c1"], published: false });
  });

  it("una entrada de inventario envía Idempotency-Key", async () => {
    const row = { productId: "p1", code: "PRD-000001", name: "59FIFTY Yankees", brandName: "New Era", available: 0, reserved: 0, onHand: 0, active: true, updatedAt: "2026-12-22T00:00:00Z" };
    const { calls } = fakeApi({
      ...me,
      "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "t", headerName: "X-CSRF-Token" } } }),
      "GET /api/admin/inventory": () => ({ status: 200, body: { data: { items: [row], page: 1, limit: 100, total: 1 } } }),
      "GET /api/admin/inventory/p1/movements": () => ({ status: 200, body: { data: { items: [], page: 1, limit: 50, total: 0 } } }),
      "POST /api/admin/inventory/p1/entries": () => ({ status: 201, body: { data: { availableAfter: 5 } } })
    });
    renderAt("/admin/inventario?producto=p1");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Cantidad"), "5");
    await user.click(screen.getByRole("button", { name: "Registrar entrada" }));
    await screen.findByText("Listo: ahora hay 5 disponible(s).");
    const post = calls.find((call) => call.method === "POST");
    expect((post?.init?.headers as Record<string, string>)["Idempotency-Key"]).toMatch(/[0-9a-f-]{36}/);
  });
});
