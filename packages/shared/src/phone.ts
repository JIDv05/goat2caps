/**
 * Teléfonos (Honduras por defecto). Adaptado de Betech (customer-phone.ts, D-45):
 *  - Honduras: 8 dígitos, o 504 + 8 dígitos.
 *  - EE. UU.: 10 dígitos, o 1 + 10 dígitos.
 *  - Otro país: solo con "+" y su código, de 8 a 15 dígitos.
 * Se aceptan espacios, guiones y paréntesis; nunca más de 15 dígitos.
 */
export const PHONE_MAX_DIGITS = 15;
export const PHONE_MAX_LENGTH = 20;

/** "" si el número es válido; si no, qué corregir (en español). */
export function phoneProblem(value: string): string {
  const text = value.trim();
  if (!text) return "Escribe un número de teléfono.";
  if (text.length > PHONE_MAX_LENGTH) return "El número es demasiado largo.";
  if (!/^\+?[\d\s()-]+$/.test(text)) return "Usa solo números; puede empezar con + y llevar espacios o guiones.";
  const digits = text.replace(/\D/g, "");
  if (digits.length > PHONE_MAX_DIGITS) return `El número no puede tener más de ${PHONE_MAX_DIGITS} dígitos.`;
  const international = text.startsWith("+");
  if (digits.length === 8 && !international) return "";
  if (digits.length === 11 && digits.startsWith("504")) return "";
  if (digits.length === 10 && !international) return "";
  if (digits.length === 11 && digits.startsWith("1")) return "";
  if (international && digits.length >= 8) return "";
  return "Escribe un número de Honduras (8 dígitos) o de EE. UU. (10 dígitos), o empieza con + y el código del país.";
}

/**
 * Dígitos con código de país, listos para wa.me o para guardar normalizados.
 * Un número hondureño de 8 dígitos recibe 504; uno de EE. UU. de 10 dígitos recibe 1.
 * Debe llamarse solo con un número que `phoneProblem` aceptó.
 */
export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 8 && !value.trim().startsWith("+")) return `504${digits}`;
  if (digits.length === 10 && !value.trim().startsWith("+")) return `1${digits}`;
  return digits;
}
