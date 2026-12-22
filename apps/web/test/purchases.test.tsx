import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { AuthProvider } from "../src/lib/auth.js";
import { routes } from "../src/router.js";
import { adminUser, fakeApi } from "./fake-api.js";

const user = { ...adminUser, permissions: [...adminUser.permissions, "purchases:read", "purchases:write", "catalog:read"] };

describe("nueva adquisición", () => {
  it("un encargo pendiente se agrega con su pedido y cantidad fija, y se envía con Idempotency-Key", async () => {
    const { calls } = fakeApi({
      "GET /api/auth/me": () => ({ status: 200, body: { data: { user, csrfToken: "t" } } }),
      "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "t", headerName: "X-CSRF-Token" } } }),
      "GET /api/admin/suppliers": () => ({ status: 200, body: { data: { items: [{ id: "s1", tradeName: "Distribuidora Caps", defaultLeadTimeDays: 7 }], page: 1, limit: 100, total: 1 } } }),
      "GET /api/admin/purchases/pending-order-items": () => ({ status: 200, body: { data: [{
        orderId: "o1", orderCode: "PED-2026-000001", customerName: "Carlos", itemId: "i1", productId: "p1", productCode: "PRD-000001",
        productName: "59FIFTY Yankees", quantity: 2, referenceCostCents: "65000", depositVerifiedAt: "2026-12-22T00:00:00Z"
      }] } }),
      "POST /api/admin/purchases": () => ({ status: 201, body: { data: { id: "pu1" } } }),
      "GET /api/admin/purchases/pu1": () => ({ status: 404, body: { error: { code: "NOT_FOUND", message: "fin" } } })
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><AuthProvider><RouterProvider router={createMemoryRouter(routes, { initialEntries: ["/admin/adquisiciones/nueva"] })} /></AuthProvider></QueryClientProvider>);
    const actor = userEvent.setup();
    await screen.findByRole("option", { name: /Distribuidora Caps/ });
    await actor.selectOptions(screen.getByLabelText("Proveedor"), "s1");
    await actor.click(await screen.findByRole("checkbox"));
    expect((screen.getByLabelText("Cantidad de 59FIFTY Yankees") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("L 1,300.00")).toBeTruthy();
    await actor.click(screen.getByRole("button", { name: "Solicitar al proveedor" }));
    await screen.findByText("fin");
    const post = calls.find((call) => call.method === "POST" && call.path === "/api/admin/purchases");
    expect(JSON.parse(String(post?.init?.body))).toMatchObject({ supplierId: "s1", lines: [{ productId: "p1", quantity: 2, unitCost: "650.00", orderId: "o1", orderItemId: "i1" }] });
    expect((post?.init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
  });
});
