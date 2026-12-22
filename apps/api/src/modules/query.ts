/** Escapa texto del usuario antes de usarlo en una expresión regular de MongoDB. */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
