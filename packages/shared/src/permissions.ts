/**
 * Catálogo cerrado de permisos (ADR-06). La API los exige con `requirePermission`; la web solo
 * los usa para decidir qué mostrar. Un rol guarda una lista de estas claves.
 */
export const PERMISSIONS = {
  DASHBOARD_VIEW: "dashboard:view",
  CATALOG_READ: "catalog:read",
  CATALOG_WRITE: "catalog:write",
  INVENTORY_READ: "inventory:read",
  INVENTORY_ADJUST: "inventory:adjust",
  SUPPLIERS_READ: "suppliers:read",
  SUPPLIERS_WRITE: "suppliers:write",
  PURCHASES_READ: "purchases:read",
  PURCHASES_WRITE: "purchases:write",
  PURCHASES_RECEIVE: "purchases:receive",
  CUSTOMERS_READ: "customers:read",
  CUSTOMERS_WRITE: "customers:write",
  ORDERS_READ: "orders:read",
  ORDERS_WRITE: "orders:write",
  ORDERS_CANCEL: "orders:cancel",
  PAYMENTS_READ: "payments:read",
  PAYMENTS_REGISTER: "payments:register",
  PAYMENTS_VERIFY: "payments:verify",
  PAYMENTS_REFUND: "payments:refund",
  DELIVERIES_READ: "deliveries:read",
  DELIVERIES_WRITE: "deliveries:write",
  EXPENSES_READ: "expenses:read",
  EXPENSES_WRITE: "expenses:write",
  FINANCE_READ: "finance:read",
  REPORTS_VIEW: "reports:view",
  USERS_MANAGE: "users:manage",
  ROLES_MANAGE: "roles:manage",
  AUDIT_READ: "audit:read",
  SETTINGS_MANAGE: "settings:manage"
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const PERMISSION_VALUES = Object.values(PERMISSIONS) as [Permission, ...Permission[]];

/** Etiquetas en español, agrupadas por módulo, para la pantalla de Roles y permisos. */
export const PERMISSION_GROUPS: ReadonlyArray<{ module: string; permissions: ReadonlyArray<{ key: Permission; label: string }> }> = [
  { module: "Dashboard", permissions: [{ key: "dashboard:view", label: "Ver dashboard" }] },
  { module: "Catálogo", permissions: [
    { key: "catalog:read", label: "Ver productos, marcas y categorías" },
    { key: "catalog:write", label: "Crear y editar productos, marcas y categorías" }
  ] },
  { module: "Inventario", permissions: [
    { key: "inventory:read", label: "Ver existencias e historial" },
    { key: "inventory:adjust", label: "Registrar entradas y ajustes" }
  ] },
  { module: "Proveedores", permissions: [
    { key: "suppliers:read", label: "Ver proveedores" },
    { key: "suppliers:write", label: "Crear y editar proveedores" }
  ] },
  { module: "Adquisiciones", permissions: [
    { key: "purchases:read", label: "Ver adquisiciones" },
    { key: "purchases:write", label: "Crear y solicitar adquisiciones" },
    { key: "purchases:receive", label: "Confirmar recepción" }
  ] },
  { module: "Clientes", permissions: [
    { key: "customers:read", label: "Ver clientes" },
    { key: "customers:write", label: "Crear y editar clientes" }
  ] },
  { module: "Pedidos", permissions: [
    { key: "orders:read", label: "Ver pedidos" },
    { key: "orders:write", label: "Registrar y editar pedidos" },
    { key: "orders:cancel", label: "Cancelar pedidos" }
  ] },
  { module: "Pagos", permissions: [
    { key: "payments:read", label: "Ver pagos" },
    { key: "payments:register", label: "Registrar pagos y comprobantes" },
    { key: "payments:verify", label: "Verificar o rechazar pagos" },
    { key: "payments:refund", label: "Registrar devoluciones y resolver cancelaciones" }
  ] },
  { module: "Entregas", permissions: [
    { key: "deliveries:read", label: "Ver entregas" },
    { key: "deliveries:write", label: "Programar, despachar y cerrar entregas" }
  ] },
  { module: "Gastos y finanzas", permissions: [
    { key: "expenses:read", label: "Ver gastos" },
    { key: "expenses:write", label: "Registrar y anular gastos" },
    { key: "finance:read", label: "Ver finanzas" },
    { key: "reports:view", label: "Ver reportes" }
  ] },
  { module: "Administración", permissions: [
    { key: "users:manage", label: "Administrar usuarios" },
    { key: "roles:manage", label: "Administrar roles y permisos" },
    { key: "audit:read", label: "Consultar auditoría" },
    { key: "settings:manage", label: "Cambiar configuración" }
  ] }
];

/** Roles de sistema creados por `db:migrate`. No se eliminan. */
export const SYSTEM_ROLE_KEYS = { ADMIN: "admin", PARTICIPANT: "participant" } as const;
export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[keyof typeof SYSTEM_ROLE_KEYS];

/**
 * Permisos iniciales del Participante: vacío a propósito. Qué puede hacer está pendiente (P-01);
 * el administrador los asigna desde Roles y permisos cuando se decida.
 */
export const PARTICIPANT_DEFAULT_PERMISSIONS: readonly Permission[] = [];

export function hasPermission(granted: readonly string[], permission: Permission): boolean {
  return granted.includes(permission);
}
