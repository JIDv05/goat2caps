import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

const control = "w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-paper placeholder:text-muted/60 focus:border-accent focus:outline-none";

export function TextField({ label, hint, error, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | undefined }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wider text-muted">{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-help` : undefined} {...props} className={control} />
      {(error || hint) && <p id={`${id}-help`} className={`text-xs ${error ? "text-accent" : "text-muted"}`}>{error ?? hint}</p>}
    </div>
  );
}

export function SelectField({ label, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wider text-muted">{label}</label>
      <select id={id} {...props} className={control}>{children}</select>
    </div>
  );
}
