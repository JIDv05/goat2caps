import type { RequestHandler } from "express";
import type { Environment } from "../config/env.js";
import { AppError } from "../errors/app-error.js";
import { constantTimeStringEqual, readCookie, verifyDoubleSubmitCsrf } from "../security/cookies.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF de doble envío (Betech): la cabecera debe coincidir con la cookie y, con sesión, con el
 * token guardado en la sesión. Se aplica a todo método que escribe.
 */
export function createCsrfProtection(environment: Environment): RequestHandler {
  return (request, _response, next) => {
    if (SAFE_METHODS.has(request.method)) {
      next();
      return;
    }
    try {
      verifyDoubleSubmitCsrf(request, environment);
      const auth = request.auth;
      if (auth && !constantTimeStringEqual(auth.session.csrfToken, readCookie(request, environment.CSRF_COOKIE_NAME) ?? "")) {
        throw new AppError(403, "CSRF_REJECTED", "La solicitud no superó la validación CSRF");
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
