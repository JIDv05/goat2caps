import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import type { Permission } from "@goat2caps/shared";
import { Spinner } from "../../components/ui/Feedback.js";
import { useAuth } from "../../lib/auth.js";

/** Exige sesión; con contraseña temporal lleva al cambio obligatorio. */
export function RequireAuth() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status === "loading") return <Spinner label="Verificando sesión…" />;
  if (auth.status === "signed-out") return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (auth.user?.mustChangePassword && location.pathname !== "/admin/cambiar-contrasena") {
    return <Navigate to="/admin/cambiar-contrasena" replace />;
  }
  return <Outlet />;
}

/** Oculta pantallas sin permiso. Es solo comodidad: la API vuelve a validar cada petición. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const auth = useAuth();
  if (!auth.can(permission)) {
    return (
      <div className="py-16 text-center">
        <p className="font-display text-3xl uppercase">Sin acceso</p>
        <p className="mt-2 text-sm text-muted">Tu rol no tiene permiso para ver esta sección.</p>
      </div>
    );
  }
  return <>{children}</>;
}
