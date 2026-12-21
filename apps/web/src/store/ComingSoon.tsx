import { Logo } from "../components/ui/Logo.js";

/** Portada provisional: la tienda pública se construye en la Etapa 4. */
export function ComingSoon() {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-6 text-center">
      <div aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-transparent via-accent to-transparent opacity-60" />
      <div className="relative">
        <Logo className="text-6xl sm:text-8xl" />
        <p className="mt-6 text-xs uppercase tracking-[0.4em] text-muted">Tienda en construcción</p>
      </div>
    </main>
  );
}
