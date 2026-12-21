import { Router } from "express";
import type { Environment } from "../../config/env.js";
import { createAuthentication } from "../../middleware/authenticate.js";
import { createCsrfProtection } from "../../middleware/csrf.js";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import { noStore } from "../../middleware/security-headers.js";
import { createAuthController } from "./auth.controller.js";

/**
 * /api/auth — login con CSRF previo (el formulario pide /csrf primero) y límite por IP además
 * del límite por correo + IP del servicio. `me`, `logout` y `change-password` exigen sesión
 * pero no exigen haber cambiado la contraseña temporal.
 */
export function createAuthRouter(environment: Environment): Router {
  const router = Router();
  const controller = createAuthController(environment);
  const csrf = createCsrfProtection(environment);
  const authenticate = createAuthentication(environment);
  const loginLimiter = createRateLimiter({ limit: 30, windowMs: 15 * 60_000 });

  router.use(noStore);
  router.get("/csrf", controller.csrf);
  router.post("/login", loginLimiter, csrf, controller.login);
  router.get("/me", authenticate, controller.me);
  router.post("/logout", authenticate, csrf, controller.logout);
  router.post("/change-password", authenticate, csrf, controller.changePassword);
  return router;
}
