import type { Request } from "express";
import { AppError } from "../errors/app-error.js";

/**
 * Cabecera `Idempotency-Key` obligatoria en escrituras que mueven stock o dinero: si la red
 * reintenta la petición, la operación no se aplica dos veces.
 */
export function idempotencyKeyOf(request: Request): string {
  const key = request.get("Idempotency-Key")?.trim() ?? "";
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) {
    throw new AppError(400, "IDEMPOTENCY_KEY_REQUIRED", "Falta la clave de la operación; recarga la página e inténtalo de nuevo");
  }
  return key;
}
