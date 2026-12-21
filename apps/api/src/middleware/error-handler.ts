import type { ErrorRequestHandler, RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";
import { logError } from "../logger.js";
import { PasswordHashCapacityError } from "../security/password.js";

/** Manejo centralizado de errores (Betech): respuesta JSON estable y log sin mensajes internos. */
export const notFoundHandler: RequestHandler = (_request, _response, next) => {
  next(new AppError(404, "NOT_FOUND", "No existe la ruta solicitada"));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, request, response, _next) => {
  const appError = error instanceof AppError ? error : normalize(error);
  const statusCode = appError?.statusCode ?? 500;
  const code = appError?.code ?? "INTERNAL_SERVER_ERROR";
  const requestId = request.requestId ?? null;
  logError({
    event: "http_error",
    requestId,
    method: request.method,
    path: request.path,
    statusCode,
    errorCode: code,
    errorType: error instanceof Error ? error.constructor.name : "UnknownError"
  });
  response.status(statusCode).json({
    error: {
      code,
      message: appError?.message ?? "Ocurrió un error inesperado",
      requestId,
      ...(appError?.details ? { details: appError.details } : {})
    }
  });
};

function normalize(error: unknown): AppError | undefined {
  if (error instanceof PasswordHashCapacityError) {
    return new AppError(503, "AUTHENTICATION_BUSY", "El servicio de autenticación está ocupado; intenta de nuevo");
  }
  if (isDuplicateKey(error)) {
    return new AppError(409, "DUPLICATE", "Ya existe un registro con esos datos");
  }
  if (error instanceof Error && "type" in error) {
    if (error.type === "entity.too.large") return new AppError(413, "PAYLOAD_TOO_LARGE", "El cuerpo de la solicitud es demasiado grande");
    if (error.type === "entity.parse.failed") return new AppError(400, "INVALID_JSON", "El cuerpo de la solicitud debe ser JSON válido");
  }
  return undefined;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === 11000;
}
