import { Router } from "express";
import type { Environment } from "../config/env.js";
import { createAuthentication, requirePasswordChangeComplete } from "../middleware/authenticate.js";
import { createCsrfProtection } from "../middleware/csrf.js";
import { noStore } from "../middleware/security-headers.js";
import { createAuditRouter } from "./audit/audit.routes.js";
import { createBrandsRouter, createCategoriesRouter, createProductsRouter } from "./catalog/catalog.routes.js";
import { createCustomersRouter } from "./customers/customers.routes.js";
import { createDashboardRouter, createReportsRouter } from "./dashboard/dashboard.routes.js";
import { createDeliveriesRouter } from "./deliveries/deliveries.routes.js";
import { createExpensesRouter } from "./expenses/expenses.routes.js";
import { createFilesRouter } from "./files/files.routes.js";
import { createFinanceRouter } from "./finance/finance.routes.js";
import { createInventoryRouter } from "./inventory/inventory.routes.js";
import { createOrdersRouter } from "./orders/orders.routes.js";
import { createPaymentsRouter } from "./payments/payments.routes.js";
import { createPurchasesRouter } from "./purchases/purchases.routes.js";
import { createRolesRouter } from "./roles/roles.routes.js";
import { createSettingsRouter } from "./settings/settings.routes.js";
import { createSuppliersRouter } from "./suppliers/suppliers.routes.js";
import { createUsersRouter } from "./users/users.routes.js";

/**
 * Tabla de módulos administrativos. Cada etapa añade aquí su router. La prueba
 * `admin-permissions.test.ts` recorre esta tabla y exige que toda ruta tenga un permiso.
 */
export function adminModules(): Array<{ path: string; router: Router }> {
  return [
    { path: "/users", router: createUsersRouter() },
    { path: "/roles", router: createRolesRouter() },
    { path: "/settings", router: createSettingsRouter() },
    { path: "/audit", router: createAuditRouter() },
    { path: "/files", router: createFilesRouter() },
    { path: "/brands", router: createBrandsRouter() },
    { path: "/categories", router: createCategoriesRouter() },
    { path: "/products", router: createProductsRouter() },
    { path: "/inventory", router: createInventoryRouter() },
    { path: "/suppliers", router: createSuppliersRouter() },
    { path: "/customers", router: createCustomersRouter() },
    { path: "/orders", router: createOrdersRouter() },
    { path: "/payments", router: createPaymentsRouter() },
    { path: "/purchases", router: createPurchasesRouter() },
    { path: "/deliveries", router: createDeliveriesRouter() },
    { path: "/expenses", router: createExpensesRouter() },
    { path: "/finance", router: createFinanceRouter() },
    { path: "/dashboard", router: createDashboardRouter() },
    { path: "/reports", router: createReportsRouter() }
  ];
}

/** /api/admin: sesión → contraseña definitiva → CSRF en escrituras → permiso por módulo. */
export function createAdminRouter(environment: Environment, modules = adminModules()): Router {
  const router = Router();
  router.use(noStore);
  router.use(createAuthentication(environment));
  router.use(requirePasswordChangeComplete);
  router.use(createCsrfProtection(environment));
  for (const module of modules) router.use(module.path, module.router);
  return router;
}
