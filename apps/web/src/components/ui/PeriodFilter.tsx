import { useState } from "react";
import { hondurasToday, monthStart } from "../../lib/dates.js";
import { Button } from "./Button.js";

export interface Period { from: string; to: string }

export function currentMonth(): Period {
  return { from: monthStart(), to: hondurasToday() };
}

/** Rango de fechas (días de Honduras). Se aplica al pulsar, no en cada tecla. */
export function PeriodFilter({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  const [draft, setDraft] = useState(value);
  const valid = draft.from !== "" && draft.to !== "" && draft.from <= draft.to;
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); if (valid) onChange(draft); }}>
      <label className="text-xs font-semibold uppercase tracking-wider text-muted">Desde
        <input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} className="mt-1 block rounded-md border border-line bg-ink px-3 py-2 text-sm text-paper" />
      </label>
      <label className="text-xs font-semibold uppercase tracking-wider text-muted">Hasta
        <input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} className="mt-1 block rounded-md border border-line bg-ink px-3 py-2 text-sm text-paper" />
      </label>
      <Button type="submit" variant="secondary" disabled={!valid}>Ver periodo</Button>
      {!valid && <span className="text-xs text-accent">La fecha inicial debe ser anterior a la final.</span>}
    </form>
  );
}

export const periodQuery = (period: Period) => `from=${period.from}&to=${period.to}`;
