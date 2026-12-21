/** Error de negocio o de petición con código estable y mensaje seguro en español. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    /** Datos no sensibles para el cliente (p. ej. campos inválidos). */
    readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (message = "No se encontró el recurso") => new AppError(404, "NOT_FOUND", message);
export const conflict = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(409, code, message, details);
export const forbidden = (message = "No tienes permiso para esta acción") => new AppError(403, "FORBIDDEN", message);
