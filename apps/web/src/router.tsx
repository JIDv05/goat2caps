import { createBrowserRouter, Navigate } from "react-router";
import { PERMISSIONS } from "@goat2caps/shared";
import { AuditPage } from "./admin/features/audit/AuditPage.js";
import { TaxonomyPage } from "./admin/features/catalog/TaxonomyPage.js";
import { CustomersPage } from "./admin/features/customers/CustomersPage.js";
import { ExpensesPage } from "./admin/features/expenses/ExpensesPage.js";
import { FinancePage } from "./admin/features/finance/FinancePage.js";
import { ReportsPage } from "./admin/features/reports/ReportsPage.js";
import { NewOrderPage } from "./admin/features/orders/NewOrderPage.js";
import { OrderDetailPage } from "./admin/features/orders/OrderDetailPage.js";
import { OrdersPage } from "./admin/features/orders/OrdersPage.js";
import { PaymentsPage } from "./admin/features/payments/PaymentsPage.js";
import { DeliveriesPage } from "./admin/features/deliveries/DeliveriesPage.js";
import { NewPurchasePage } from "./admin/features/purchases/NewPurchasePage.js";
import { PurchaseDetailPage } from "./admin/features/purchases/PurchaseDetailPage.js";
import { PurchasesPage } from "./admin/features/purchases/PurchasesPage.js";
import { SuppliersPage } from "./admin/features/suppliers/SuppliersPage.js";
import { InventoryPage } from "./admin/features/inventory/InventoryPage.js";
import { ProductFormPage } from "./admin/features/products/ProductFormPage.js";
import { ProductsPage } from "./admin/features/products/ProductsPage.js";
import { ChangePasswordPage } from "./admin/features/auth/ChangePasswordPage.js";
import { LoginPage } from "./admin/features/auth/LoginPage.js";
import { AdminHome } from "./admin/features/home/AdminHome.js";
import { RolesPage } from "./admin/features/roles/RolesPage.js";
import { SettingsPage } from "./admin/features/settings/SettingsPage.js";
import { UsersPage } from "./admin/features/users/UsersPage.js";
import { AdminShell } from "./admin/layout/AdminShell.js";
import { RequireAuth, RequirePermission } from "./admin/layout/guards.js";
import { ComingSoon } from "./store/ComingSoon.js";

export const routes = [
  { path: "/", element: <ComingSoon /> },
  { path: "/admin/login", element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: "/admin/cambiar-contrasena", element: <ChangePasswordPage /> },
      {
        path: "/admin",
        element: <AdminShell />,
        children: [
          { index: true, element: <AdminHome /> },
          { path: "pedidos", element: <RequirePermission permission={PERMISSIONS.ORDERS_READ}><OrdersPage /></RequirePermission> },
          { path: "pedidos/nuevo", element: <RequirePermission permission={PERMISSIONS.ORDERS_WRITE}><NewOrderPage /></RequirePermission> },
          { path: "pedidos/:id", element: <RequirePermission permission={PERMISSIONS.ORDERS_READ}><OrderDetailPage /></RequirePermission> },
          { path: "adquisiciones", element: <RequirePermission permission={PERMISSIONS.PURCHASES_READ}><PurchasesPage /></RequirePermission> },
          { path: "adquisiciones/nueva", element: <RequirePermission permission={PERMISSIONS.PURCHASES_WRITE}><NewPurchasePage /></RequirePermission> },
          { path: "adquisiciones/:id", element: <RequirePermission permission={PERMISSIONS.PURCHASES_READ}><PurchaseDetailPage /></RequirePermission> },
          { path: "entregas", element: <RequirePermission permission={PERMISSIONS.DELIVERIES_READ}><DeliveriesPage /></RequirePermission> },
          { path: "pagos", element: <RequirePermission permission={PERMISSIONS.PAYMENTS_READ}><PaymentsPage /></RequirePermission> },
          { path: "gastos", element: <RequirePermission permission={PERMISSIONS.EXPENSES_READ}><ExpensesPage /></RequirePermission> },
          { path: "finanzas", element: <RequirePermission permission={PERMISSIONS.FINANCE_READ}><FinancePage /></RequirePermission> },
          { path: "reportes", element: <RequirePermission permission={PERMISSIONS.REPORTS_VIEW}><ReportsPage /></RequirePermission> },
          { path: "productos", element: <RequirePermission permission={PERMISSIONS.CATALOG_READ}><ProductsPage /></RequirePermission> },
          { path: "productos/:id", element: <RequirePermission permission={PERMISSIONS.CATALOG_READ}><ProductFormPage /></RequirePermission> },
          { path: "inventario", element: <RequirePermission permission={PERMISSIONS.INVENTORY_READ}><InventoryPage /></RequirePermission> },
          { path: "marcas", element: <RequirePermission permission={PERMISSIONS.CATALOG_READ}><TaxonomyPage key="brands" kind="brands" /></RequirePermission> },
          { path: "proveedores", element: <RequirePermission permission={PERMISSIONS.SUPPLIERS_READ}><SuppliersPage /></RequirePermission> },
          { path: "clientes", element: <RequirePermission permission={PERMISSIONS.CUSTOMERS_READ}><CustomersPage /></RequirePermission> },
          { path: "categorias", element: <RequirePermission permission={PERMISSIONS.CATALOG_READ}><TaxonomyPage key="categories" kind="categories" /></RequirePermission> },
          { path: "usuarios", element: <RequirePermission permission={PERMISSIONS.USERS_MANAGE}><UsersPage /></RequirePermission> },
          { path: "roles", element: <RequirePermission permission={PERMISSIONS.ROLES_MANAGE}><RolesPage /></RequirePermission> },
          { path: "auditoria", element: <RequirePermission permission={PERMISSIONS.AUDIT_READ}><AuditPage /></RequirePermission> },
          { path: "configuracion", element: <RequirePermission permission={PERMISSIONS.SETTINGS_MANAGE}><SettingsPage /></RequirePermission> }
        ]
      }
    ]
  },
  { path: "*", element: <Navigate to="/" replace /> }
];

export const createRouter = () => createBrowserRouter(routes);
