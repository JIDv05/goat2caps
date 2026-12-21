import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-paper hover:bg-accent-strong",
  secondary: "bg-surface-2 text-paper border border-line hover:border-muted",
  ghost: "text-muted hover:text-paper hover:bg-surface-2",
  danger: "bg-transparent text-accent border border-accent/60 hover:bg-accent hover:text-paper"
};

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold uppercase tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    />
  );
}
