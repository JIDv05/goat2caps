import express from "express";
import mongoose from "mongoose";
import type { Environment } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createOriginGuard } from "./middleware/origin-guard.js";
import { validateRequestBody } from "./middleware/request-body.js";
import { requestLogger } from "./middleware/request-logger.js";
import { securityHeaders } from "./middleware/security-headers.js";
import { createAdminRouter } from "./modules/admin.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createPublicRouter } from "./modules/public.js";

export function createApp(environment: Environment) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", environment.TRUST_PROXY_HOPS);
  app.use(securityHeaders);
  app.use(requestLogger);
  app.use(express.json({ limit: "100kb" }));
  app.use(validateRequestBody);
  app.use(createOriginGuard(environment));

  app.get(["/health", "/api/health"], (_request, response) => {
    const ready = mongoose.connection.readyState === 1;
    response.status(ready ? 200 : 503).json({ status: ready ? "ok" : "unavailable" });
  });

  app.use("/api/public", createPublicRouter(environment));
  app.use("/api/auth", createAuthRouter(environment));
  app.use("/api/admin", createAdminRouter(environment));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
