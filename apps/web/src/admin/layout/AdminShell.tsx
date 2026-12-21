import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { Logo } from "../../components/ui/Logo.js";
import { useAuth } from "../../lib/auth.js";
import { visibleNav } from "../navigation.js";

export function AdminShell() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const items = visibleNav(auth.can);

  const nav = (
    <nav aria-label="Módulos" className="flex flex-col gap-1">
      <NavLink to="/admin" end className={linkClass} onClick={() => setOpen(false)}>Inicio</NavLink>
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} className={linkClass} onClick={() => setOpen(false)}>{item.label}</NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="hidden border-r border-line bg-surface lg:flex lg:flex-col lg:gap-8 lg:p-6">
        <Logo className="text-3xl" />
        {nav}
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-8">
          <button type="button" className="text-sm font-semibold uppercase text-muted lg:hidden" onClick={() => setOpen(!open)} aria-expanded={open}>
            Menú
          </button>
          <Logo className="text-2xl lg:hidden" />
          <div className="ml-auto flex items-center gap-4 text-sm">
            <span className="hidden text-muted sm:inline">{auth.user?.name} · {auth.user?.role.name}</span>
            <button
              type="button"
              className="font-semibold uppercase tracking-wide text-muted hover:text-paper"
              onClick={async () => {
                await auth.signOut();
                navigate("/admin/login", { replace: true });
              }}
            >
              Salir
            </button>
          </div>
        </header>
        {open && <div className="border-b border-line bg-surface p-4 lg:hidden">{nav}</div>}
        <main className="flex-1 px-4 py-8 sm:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function linkClass({ isActive }: { isActive: boolean }) {
  return `rounded-md px-3 py-2 text-sm font-semibold uppercase tracking-wide transition-colors ${
    isActive ? "bg-accent text-paper" : "text-muted hover:bg-surface-2 hover:text-paper"
  }`;
}
