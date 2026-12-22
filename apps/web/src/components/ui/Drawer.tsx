import { useEffect, type ReactNode } from "react";

/** Panel lateral para formularios (pantalla completa en móvil). Se cierra con Escape. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label={title} className="relative h-full w-full max-w-lg overflow-y-auto border-l border-line bg-surface p-6">
        <header className="mb-6 flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl uppercase">{title}</h2>
          <button type="button" onClick={onClose} className="text-sm font-semibold uppercase text-muted hover:text-paper">Cerrar</button>
        </header>
        {children}
      </aside>
    </div>
  );
}
