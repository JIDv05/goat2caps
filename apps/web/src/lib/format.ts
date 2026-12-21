const dateTime = new Intl.DateTimeFormat("es-HN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Tegucigalpa"
});

export function formatDateTime(iso: string | null): string {
  return iso ? dateTime.format(new Date(iso)) : "—";
}

/** "50499998888" → "+504 9999-8888" para mostrar. */
export function formatPhone(digits: string | null): string {
  if (!digits) return "—";
  if (digits.length === 11 && digits.startsWith("504")) return `+504 ${digits.slice(3, 7)}-${digits.slice(7)}`;
  return `+${digits}`;
}
