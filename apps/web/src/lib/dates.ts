/** Fecha de hoy en Honduras como AAAA-MM-DD (la zona del negocio, no la del navegador). */
export function hondurasToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Tegucigalpa" }).format(now);
}

/** Primer día del mes en curso en Honduras. */
export function monthStart(now = new Date()): string {
  return `${hondurasToday(now).slice(0, 7)}-01`;
}

const dateOnly = new Intl.DateTimeFormat("es-HN", { dateStyle: "medium", timeZone: "America/Tegucigalpa" });

/** "2026-12-22" o un ISO completo → "22 dic 2026". */
export function formatDate(value: string): string {
  return dateOnly.format(new Date(value.length === 10 ? `${value}T12:00:00-06:00` : value));
}
