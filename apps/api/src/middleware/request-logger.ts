import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { logInfo } from "../logger.js";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

/** Asigna un identificador a cada petición y registra método, ruta (sin query), estado y duración. */
export const requestLogger: RequestHandler = (request, response, next) => {
  const requestId = randomUUID();
  const startedAt = performance.now();
  request.requestId = requestId;
  response.setHeader("X-Request-Id", requestId);
  response.on("finish", () => {
    logInfo({
      event: "http_request",
      requestId,
      method: request.method,
      path: request.path,
      statusCode: response.statusCode,
      durationMs: Math.round(performance.now() - startedAt)
    });
  });
  next();
};
