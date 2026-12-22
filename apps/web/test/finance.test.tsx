import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import type { DashboardView } from "@goat2caps/shared";
import { AuthProvider } from "../src/lib/auth.js";
import { routes } from "../src/router.js";
import { adminUser, fakeApi } from "./fake-api.js";

const session = (permissions: string[]) => ({
  "GET /api/auth/me": () => ({ status: 200, body: { data: { user: { ...adminUser, permissions }, csrfToken: "t" } } }),
  "GET /api/auth/csrf": () => ({ status: 200, body: { data: { csrfToken: "t", headerName: "X-CSRF-Token" } } })
});

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><AuthProvider><RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} /></AuthProvider></QueryClientProvider>);
}

afterEach(() => vi.restoreAllMocks());

const dashboard: DashboardView = {
  generatedAt: "2026-12-22T18:00:00Z",
  today: { date: "2026-12-22", verifiedIncomeCents: "150000", deliveredOrders: 1, deliveredAmountCents: "120000", newOrders: 3 },
  month: { label: "2026-12", verifiedIncomeCents: "900000", depositsVerifiedCents: "300000", deliveredOrders: 6, deliveredAmountCents: "720000", estimatedGrossMarginCents: "250000", linesWithoutCost: 2, cancellations: 1 },
  orders: { awaitingDeposit: 2, inProgress: 5, withOnDemand: 3, awaitingBalance: 1, readyForDelivery: 2 },
  money: { customerBalancesCents: "480000", pendingVerificationCents: "50000", paymentsToVerify: 1 },
  inventory: { productsInStock: 12, unitsAvailable: 40, unitsReserved: 4 },
  topDelivered: [{ productId: "p1", name: "59FIFTY Yankees", quantity: 4 }],
  topRequested: []
};

describe("dashboard", () => {
  it("muestra las cifras reales de la API con su explicación", async () => {
    fakeApi({ ...session(["dashboard:view"]), "GET /api/admin/dashboard": () => ({ status: 200, body: { data: dashboard } }) });
    renderAt("/admin");
    expect(await screen.findByText("L 1,500.00")).toBeTruthy();
    expect(screen.getByText("Mes de diciembre")).toBeTruthy();
    expect(screen.getByText(/2 línea\(s\) sin costo no se cuentan/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "59FIFTY Yankees" })).toBeTruthy();
    expect(screen.getByText("Sin datos en el mes.")).toBeTruthy();
  });

  it("sin permiso de dashboard no se pide ni se muestra", async () => {
    const { calls } = fakeApi(session(["orders:read"]));
    renderAt("/admin");
    expect((await screen.findAllByRole("link", { name: "Pedidos" })).length).toBeGreaterThan(0);
    expect(calls.some((call) => call.path === "/api/admin/dashboard")).toBe(false);
  });
});

describe("gastos", () => {
  it("registra un gasto con Idempotency-Key y lista el total sin anulados", async () => {
    const expense = (id: string, status: "ACTIVE" | "VOIDED", amountCents: string) => ({
      id, code: `GAS-2026-00000${id}`, category: "Publicidad", description: `Anuncio ${id}`, amountCents, spentAt: "2026-12-20T18:00:00.000Z",
      method: "CASH", reference: null, supplier: null, proofs: [], status, voidReason: status === "VOIDED" ? "Duplicado" : null, createdBy: "Dueño", createdAt: "2026-12-20T18:00:00Z"
    });
    const { calls } = fakeApi({
      ...session(["expenses:read", "expenses:write", "suppliers:read"]),
      "GET /api/admin/expenses": () => ({ status: 200, body: { data: { items: [expense("1", "ACTIVE", "35050"), expense("2", "VOIDED", "10000")], page: 1, limit: 100, total: 2 } } }),
      "GET /api/admin/expenses/categories": () => ({ status: 200, body: { data: ["Publicidad"] } }),
      "GET /api/admin/suppliers": () => ({ status: 200, body: { data: { items: [], page: 1, limit: 100, total: 0 } } }),
      "POST /api/admin/expenses": () => ({ status: 201, body: { data: { ...expense("3", "ACTIVE", "20000"), code: "GAS-2026-000003" } } })
    });
    renderAt("/admin/gastos");
    expect(await screen.findByText("L 350.50", { selector: "strong" })).toBeTruthy();
    expect(screen.getByText("Anulado: Duplicado")).toBeTruthy();

    const actor = userEvent.setup();
    const form = screen.getByRole("heading", { name: "Registrar gasto" }).closest("section")!;
    await actor.type(within(form).getByLabelText("Categoría"), "Transporte");
    await actor.type(within(form).getByLabelText("Descripción"), "Envío de mercadería");
    await actor.type(within(form).getByLabelText("Monto (L)"), "200");
    await actor.click(within(form).getByRole("button", { name: "Registrar gasto" }));
    expect(await screen.findByText("Gasto GAS-2026-000003 registrado.")).toBeTruthy();
    const post = calls.find((call) => call.method === "POST" && call.path === "/api/admin/expenses");
    expect(JSON.parse(String(post?.init?.body))).toMatchObject({ category: "Transporte", description: "Envío de mercadería", amount: "200", method: "CASH" });
    expect((post?.init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
  });
});
