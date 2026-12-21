import { Router } from "express";
import type { Environment } from "../config/env.js";
import { createRateLimiter } from "../middleware/rate-limit.js";
import { settingsController } from "./settings/settings.controller.js";

/** /api/public: solo lectura, sin sesión, con límite por IP. Nunca expone datos internos. */
export function createPublicRouter(environment: Environment): Router {
  const router = Router();
  router.use(createRateLimiter({ limit: environment.PUBLIC_RATE_LIMIT_PER_MINUTE, windowMs: 60_000 }));
  router.get("/settings", settingsController.publicView);
  return router;
}
