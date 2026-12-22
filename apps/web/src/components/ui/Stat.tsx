import type { ReactNode } from "react";

/** Indicador con su etiqueta y una nota que explica exactamente qué cuenta. */
export function Stat({ label, value, note, tone = "neutral" }: { label: string; value: ReactNode; note?: string; tone?: "neutral" | "accent" | "success" | "warning" }) {
  const tones = { neutral: "text-paper", accent: "text-accent", success: "text-success", warning: "text-warning" };
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className={`mt-1 font-display text-2xl tabular-nums sm:text-3xl ${tones[tone]}`}>{value}</p>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}
