import { Link } from "react-router";
import { PERMISSIONS } from "@goat2caps/shared";
import { Card, PageHeader } from "../../../components/ui/Feedback.js";
import { useAuth } from "../../../lib/auth.js";
import { visibleNav } from "../../navigation.js";
import { Dashboard } from "../dashboard/Dashboard.js";

/** Inicio del panel: el dashboard (si el rol lo permite) y accesos a los módulos. */
export function AdminHome() {
  const auth = useAuth();
  const items = visibleNav(auth.can);
  const showDashboard = auth.can(PERMISSIONS.DASHBOARD_VIEW);
  return (
    <>
      <PageHeader title={`Hola, ${auth.user?.name.split(" ")[0] ?? ""}`} description="Panel administrativo de GOAT2CAPS." />
      {showDashboard && <Dashboard />}
      {!showDashboard && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((item) => (
            <Link key={item.to} to={item.to} className="group rounded-lg border border-line bg-surface p-5 transition-colors hover:border-accent">
              <span className="font-display text-xl uppercase tracking-wide group-hover:text-accent">{item.label}</span>
            </Link>
          ))}
        </div>
      )}
      {items.length === 0 && !showDashboard && (
        <Card>
          <p className="text-sm text-muted">Tu rol todavía no tiene módulos asignados. Pide a un administrador que configure tus permisos.</p>
        </Card>
      )}
    </>
  );
}
