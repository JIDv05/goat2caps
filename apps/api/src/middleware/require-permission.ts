import type { RequestHandler } from "express";
import type { Permission } from "@goat2caps/shared";
import { AppError } from "../errors/app-error.js";

/** Marca usada por la prueba que verifica que toda ruta administrativa exige un permiso. */
export const PERMISSION_GUARD = Symbol.for("goat2caps.permissionGuard");

/**
 * Autorización centralizada (ADR-06). Exige TODOS los permisos indicados. Se evalúa en el
 * backend en cada petición; ocultar botones en la web es solo comodidad.
 */
export function requirePermission(...required: [Permission, ...Permission[]]): RequestHandler {
  const handler: RequestHandler = (request, _response, next) => {
    const granted = request.auth?.permissions;
    if (!granted) {
      next(new AppError(401, "UNAUTHENTICATED", "Inicia sesión para continuar"));
      return;
    }
    if (!required.every((permission) => granted.has(permission))) {
      next(new AppError(403, "FORBIDDEN", "No tienes permiso para esta acción", { required }));
      return;
    }
    next();
  };
  Object.defineProperty(handler, PERMISSION_GUARD, { value: required });
  return handler;
}
