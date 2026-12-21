import type { ZodType } from "zod";
import { AppError } from "../errors/app-error.js";

/**
 * Valida datos de entrada con un esquema de `@goat2caps/shared`. Devuelve los datos ya
 * normalizados o lanza 400 con los campos inválidos y el primer mensaje en español.
 */
export function parseInput<T>(schema: ZodType<T>, value: unknown, code = "VALIDATION_ERROR"): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
  const first = result.error.issues.find((issue) => issue.code === "custom" || /[áéíóúñ]|Escribe|debe/.test(issue.message));
  throw new AppError(400, code, first?.message ?? "Revisa los datos enviados", { fields });
}
