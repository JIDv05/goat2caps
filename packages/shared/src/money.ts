/**
 * Dinero en centavos enteros (bigint). Adaptado de Betech (packages/shared/src/money.ts).
 * Nunca se usan números de coma flotante para importes.
 */
const DECIMAL_AMOUNT = /^(-?)(\d+)(?:\.(\d+))?$/;
const MAX_AMOUNT_TEXT_LENGTH = 128;
const MAX_SIGNED_LONG = (1n << 63n) - 1n;
const MIN_SIGNED_LONG = -(1n << 63n);

export function decimalTextToCents(value: string): bigint {
  const text = value.trim();
  if (text.length === 0 || text.length > MAX_AMOUNT_TEXT_LENGTH) {
    throw new RangeError("El importe debe ser un decimal válido");
  }

  const match = DECIMAL_AMOUNT.exec(text);
  if (!match) {
    throw new RangeError("El importe debe usar dígitos y un punto decimal opcional");
  }

  const sign = match[1] ?? "";
  const wholeText = match[2];
  const fractionText = match[3] ?? "";
  if (wholeText === undefined) {
    throw new RangeError("El importe debe ser un decimal válido");
  }
  const fraction = fractionText.padEnd(2, "0");
  let cents = BigInt(wholeText) * 100n + BigInt(fraction.slice(0, 2));
  if (fractionText.length > 2 && fractionText[2] !== undefined && fractionText[2] >= "5") {
    cents += 1n;
  }
  if (sign === "-") {
    cents = -cents;
  }
  if (cents < MIN_SIGNED_LONG || cents > MAX_SIGNED_LONG) {
    throw new RangeError("El importe supera el rango admitido de centavos");
  }
  return cents;
}

/** Why an amount typed by a person was not understood. */
export type LempirasInputProblem = "empty" | "format" | "comma-decimals" | "decimals" | "negative" | "range";
export type LempirasInput = { ok: true; cents: bigint } | { ok: false; problem: LempirasInputProblem };

const LEMPIRAS_PREFIX = /^(?:lps|hnl|l)\.?\s*/i;
const GROUPED_OR_PLAIN = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/;
/** L 999,999,999,999.99 at most: far above any real amount, far below the long limit. */
const MAX_INPUT_WHOLE_DIGITS = 12;

/**
 * Reads an amount as people write it in Honduras: "1500", "1500.5", "1,500.00", "L 1,500.00",
 * "Lps. 1,500" or "HNL 1500". Thousands use commas in groups of three and cents use a point,
 * with at most 2 decimals; nothing is rounded or guessed ("1,50" and "1.500,00" are refused).
 */
export function parseLempirasInput(value: string): LempirasInput {
  let text = value.trim();
  if (!text) return { ok: false, problem: "empty" };
  if (text.length > 40) return { ok: false, problem: "format" };
  if (text.startsWith("-")) return { ok: false, problem: "negative" };
  text = text.replace(LEMPIRAS_PREFIX, "");
  if (text.startsWith("-")) return { ok: false, problem: "negative" };
  const match = GROUPED_OR_PLAIN.exec(text);
  if (!match) {
    return /^\d+(?:[.,]\d{3})*,\d{1,2}$/.test(text)
      ? { ok: false, problem: "comma-decimals" }
      : { ok: false, problem: "format" };
  }
  const whole = (match[1] ?? "").replace(/,/g, "");
  const fraction = match[2] ?? "";
  if (fraction.length > 2) return { ok: false, problem: "decimals" };
  if (whole.replace(/^0+(?=\d)/, "").length > MAX_INPUT_WHOLE_DIGITS) return { ok: false, problem: "range" };
  return { ok: true, cents: decimalTextToCents(fraction ? `${whole}.${fraction}` : whole) };
}

export function centsToDecimalText(cents: bigint): string {
  if (typeof cents !== "bigint") {
    throw new TypeError("Los centavos deben ser un entero BigInt");
  }
  if (cents < MIN_SIGNED_LONG || cents > MAX_SIGNED_LONG) {
    throw new RangeError("El importe supera el rango admitido de centavos");
  }
  const sign = cents < 0n ? "-" : "";
  const absolute = cents < 0n ? -cents : cents;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${sign}${whole}.${fraction}`;
}

export function formatLempiras(cents: bigint): string {
  if (typeof cents !== "bigint") {
    throw new TypeError("Los centavos deben ser un entero BigInt");
  }
  if (cents < MIN_SIGNED_LONG || cents > MAX_SIGNED_LONG) {
    throw new RangeError("El importe supera el rango admitido de centavos");
  }
  const sign = cents < 0n ? "-" : "";
  const absolute = cents < 0n ? -cents : cents;
  const whole = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${sign}L ${whole}.${fraction}`;
}
