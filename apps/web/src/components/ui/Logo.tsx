/**
 * Marca tipográfica provisional. Se reemplazará por el logotipo oficial (blanco y rojo) cuando
 * se entreguen los archivos (pendiente P-19).
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display uppercase leading-none tracking-wider ${className}`} aria-label="GOAT2CAPS">
      GOAT<span className="text-accent">2</span>CAPS
    </span>
  );
}
