import { PERMISSIONS, type Permission } from "@goat2caps/shared";

export interface NavItem {
  to: string;
  label: string;
  permission: Permission;
}

/**
 * Módulos del panel disponibles. Cada etapa añade los suyos (Dashboard, Productos, Pedidos…);
 * no se muestran módulos sin implementar ni datos simulados.
 */
export const ADMIN_NAV: NavItem[] = [
  { to: "/admin/pedidos", label: "Pedidos", permission: PERMISSIONS.ORDERS_READ },
  { to: "/admin/pagos", label: "Pagos", permission: PERMISSIONS.PAYMENTS_READ },
  { to: "/admin/adquisiciones", label: "Adquisiciones", permission: PERMISSIONS.PURCHASES_READ },
  { to: "/admin/entregas", label: "Entregas", permission: PERMISSIONS.DELIVERIES_READ },
  { to: "/admin/gastos", label: "Gastos", permission: PERMISSIONS.EXPENSES_READ },
  { to: "/admin/finanzas", label: "Finanzas", permission: PERMISSIONS.FINANCE_READ },
  { to: "/admin/reportes", label: "Reportes", permission: PERMISSIONS.REPORTS_VIEW },
  { to: "/admin/productos", label: "Productos", permission: PERMISSIONS.CATALOG_READ },
  { to: "/admin/inventario", label: "Inventario", permission: PERMISSIONS.INVENTORY_READ },
  { to: "/admin/marcas", label: "Marcas", permission: PERMISSIONS.CATALOG_READ },
  { to: "/admin/categorias", label: "Categorías", permission: PERMISSIONS.CATALOG_READ },
  { to: "/admin/proveedores", label: "Proveedores", permission: PERMISSIONS.SUPPLIERS_READ },
  { to: "/admin/clientes", label: "Clientes", permission: PERMISSIONS.CUSTOMERS_READ },
  { to: "/admin/usuarios", label: "Usuarios", permission: PERMISSIONS.USERS_MANAGE },
  { to: "/admin/roles", label: "Roles y permisos", permission: PERMISSIONS.ROLES_MANAGE },
  { to: "/admin/auditoria", label: "Auditoría", permission: PERMISSIONS.AUDIT_READ },
  { to: "/admin/configuracion", label: "Configuración", permission: PERMISSIONS.SETTINGS_MANAGE }
];

export function visibleNav(can: (permission: Permission) => boolean): NavItem[] {
  return ADMIN_NAV.filter((item) => can(item.permission));
}
