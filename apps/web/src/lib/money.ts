import { formatLempiras } from "@goat2caps/shared";

/** Centavos como texto (así viajan en la API) → "L 1,200.00". */
export function formatCents(cents: string | null | undefined): string {
  return cents === null || cents === undefined ? "—" : formatLempiras(BigInt(cents));
}

/** Centavos como texto → "1200.00" para precargar un campo editable. */
export function centsToInput(cents: string | null | undefined): string {
  if (!cents) return "";
  const value = BigInt(cents);
  return `${value / 100n}.${(value % 100n).toString().padStart(2, "0")}`;
}
