import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { AuthProvider } from "../src/lib/auth.js";
import { routes } from "../src/router.js";
import { adminUser, fakeApi } from "./fake-api.js";

const user = { ...adminUser, permissions: [...adminUser.permissions, "orders:read", "orders:write", "customers:read", "catalog:read", "payments:read", "payments:register", "payments:verify"] };
const base = {
  "GET /api/auth/me": () => ({ status: 200, body: { data: { user, csrfToken: "t" } } }),
  "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "t", headerName: "X-CSRF-Token" } } })
};
const product = {
  id: "p1", code: "PRD-000001", slug: "x", name: "59FIFTY Yankees", description: "", brand: { id: "b1", name: "New Era" }, categories: [],
  priceCents: "120000", photos: [], attributes: {}, onDemand: { enabled: true, leadTimeDays: null, effectiveLeadTimeDays: 7, referenceCostCents: null },
  stock: { available: 0, reserved: 0, onHand: 0 }, availability: "ON_DEMAND", published: true, featured: false, active: true, createdAt: "", updatedAt: ""
};
const customer = { id: "c1", code: "CLI-000001", name: "Carlos Mejía", phone: "50498765432", whatsapp: null, department: null, municipality: "", address: "", notes: "", active: true, createdAt: "", updatedAt: "" };

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<QueryClientProvider client={queryClient}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return router;
}

describe("nuevo pedido", () => {
  it("muestra el adelanto del 50 % solo sobre las gorras y envía el pedido con Idempotency-Key", async () => {
    const { calls } = fakeApi({
      ...base,
      "GET /api/admin/customers": () => ({ status: 200, body: { data: { items: [customer], page: 1, limit: 8, total: 1 } } }),
      "GET /api/admin/products": () => ({ status: 200, body: { data: { items: [product], page: 1, limit: 8, total: 1 } } }),
      "POST /api/admin/orders": () => ({ status: 201, body: { data: { id: "o1" } } }),
      "GET /api/admin/orders/o1": () => ({ status: 404, body: { error: { code: "NOT_FOUND", message: "x" } } })
    });
    renderAt("/admin/pedidos/nuevo");
    const actor = userEvent.setup();
    await actor.type(await screen.findByLabelText("Buscar cliente"), "carlos");
    await actor.click(await screen.findByRole("button", { name: /Carlos Mejía/ }));
    await actor.type(screen.getByLabelText("Agregar producto"), "yankees");
    await actor.click(await screen.findByRole("button", { name: /59FIFTY Yankees/ }));
    await actor.type(screen.getByLabelText("Envío nacional (L)"), "150");

    const summary = screen.getByRole("heading", { name: "Resumen" }).closest("section")!;
    expect(within(summary).getByText("L 1,350.00")).toBeTruthy();
    expect(within(summary).getByText("L 600.00")).toBeTruthy();
    expect(within(summary).getByText("L 750.00")).toBeTruthy();

    await actor.click(screen.getByRole("button", { name: "Registrar pedido" }));
    await screen.findByText("x");
    const post = calls.find((call) => call.method === "POST" && call.path === "/api/admin/orders");
    expect(JSON.parse(String(post?.init?.body))).toEqual({ customerId: "c1", items: [{ productId: "p1", quantity: 1, fulfillment: "ON_DEMAND" }], shipping: "150", notes: "" });
    expect((post?.init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
  });
});

describe("pagos por verificar", () => {
  it("verificar llama al servidor; el abono por verificar no se muestra como pagado", async () => {
    const payment = {
      id: "pay1", code: "PAG-2026-000001", orderId: "o1", orderCode: "PED-2026-000001", customerName: "Carlos Mejía", type: "DEPOSIT", method: "BANK_TRANSFER",
      amountCents: "60000", paidAt: "2026-12-22", bankName: "BAC", bankReference: "123", proofs: [{ fileId: "f1", url: "/api/admin/payments/proofs/f1" }],
      notes: "", status: "SUBMITTED", registeredBy: null, registeredAt: "2026-12-22T00:00:00Z", verifiedBy: null, verifiedAt: null, rejectionReason: null
    };
    const { calls } = fakeApi({
      ...base,
      "GET /api/admin/payments": () => ({ status: 200, body: { data: { items: [payment], page: 1, limit: 100, total: 1 } } }),
      "POST /api/admin/payments/pay1/verify": () => ({ status: 200, body: { data: { ...payment, status: "VERIFIED" } } })
    });
    renderAt("/admin/pagos");
    const card = (await screen.findByText("L 600.00")).closest("article")!;
    expect(within(card).getByText("Por verificar")).toBeTruthy();
    expect(within(card).getByRole("link", { name: /Ver comprobante/ }).getAttribute("href")).toBe("/api/admin/payments/proofs/f1");
    await userEvent.setup().click(within(card).getByRole("button", { name: "Verificar" }));
    expect(calls.some((call) => call.method === "POST" && call.path === "/api/admin/payments/pay1/verify")).toBe(true);
  });
});
