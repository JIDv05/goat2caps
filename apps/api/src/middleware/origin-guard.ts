// Reutilizado de Betech (apps/api/src/middleware/origin-guard.ts).
import type { RequestHandler } from "express";
import type { Environment } from "../config/env.js";
import { AppError } from "../errors/app-error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function createOriginGuard(environment: Environment): RequestHandler {
  const allowedOrigins = new Set(environment.ALLOWED_ORIGINS);
  return (request, response, next) => {
    const origin = request.get("Origin");
    if (origin && !allowedOrigins.has(origin)) {
      next(new AppError(403, "ORIGIN_REJECTED", "El origen de la solicitud no está permitido"));
      return;
    }
    if (!SAFE_METHODS.has(request.method) && !origin) {
      next(new AppError(403, "ORIGIN_REQUIRED", "Se requiere un origen permitido"));
      return;
    }

    if (origin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Credentials", "true");
      response.setHeader("Access-Control-Allow-Headers", `Content-Type, Idempotency-Key, ${environment.CSRF_HEADER_NAME}`);
      response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");
      response.setHeader("Access-Control-Expose-Headers", "X-Request-Id");
      response.append("Vary", "Origin");
    }
    if (request.method === "OPTIONS") {
      response.status(204).end();
      return;
    }
    next();
  };
}
