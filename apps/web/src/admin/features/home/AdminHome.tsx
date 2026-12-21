import { Link } from "react-router";
import { Card, PageHeader } from "../../../components/ui/Feedback.js";
import { useAuth } from "../../../lib/auth.js";
import { visibleNav } from "../../navigation.js";

/**
 * Inicio del panel. Los indicadores del dashboard se calcularán con datos reales de MongoDB en
 * la Etapa 3; aquí no se muestran cifras simuladas.
 */
export function AdminHome() {
  const auth = useAuth();
  const items = visibleNav(auth.can);
  return (
    <>
      <PageHeader title={`Hola, ${auth.user?.name.split(" ")[0] ?? ""}`} description="Panel administrativo de GOAT2CAPS." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((item) => (
          <Link key={item.to} to={item.to} className="group rounded-lg border border-line bg-surface p-5 transition-colors hover:border-accent">
            <span className="font-display text-xl uppercase tracking-wide group-hover:text-accent">{item.label}</span>
          </Link>
        ))}
      </div>
      {items.length === 0 && (
        <Card>
          <p className="text-sm text-muted">Tu rol todavía no tiene módulos asignados. Pide a un administrador que configure tus permisos.</p>
        </Card>
      )}
    </>
  );
}
