// Reutilizado de Betech (apps/api/src/middleware/rate-limit.ts).
import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";

/**
 * Fixed-window, in-memory limiter keyed by client IP (`request.ip`, which honours
 * TRUST_PROXY_HOPS). Good enough for a single API instance; it resets on restart and
 * is not shared between instances.
 */
export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): RequestHandler {
  const now = options.now ?? Date.now;
  const windows = new Map<string, { startedAt: number; count: number }>();
  let lastSweep = now();

  return (request, response, next) => {
    const current = now();
    if (current - lastSweep > options.windowMs) {
      for (const [key, window] of windows) {
        if (current - window.startedAt >= options.windowMs) windows.delete(key);
      }
      lastSweep = current;
    }

    const key = request.ip ?? "unknown";
    let window = windows.get(key);
    if (!window || current - window.startedAt >= options.windowMs) {
      window = { startedAt: current, count: 0 };
      windows.set(key, window);
    }
    window.count += 1;

    const remaining = Math.max(0, options.limit - window.count);
    response.setHeader("RateLimit-Limit", String(options.limit));
    response.setHeader("RateLimit-Remaining", String(remaining));
    if (window.count > options.limit) {
      const retryAfterSeconds = Math.ceil((window.startedAt + options.windowMs - current) / 1000);
      response.setHeader("Retry-After", String(Math.max(1, retryAfterSeconds)));
      next(new AppError(429, "RATE_LIMITED", "Demasiadas solicitudes; intenta de nuevo en un momento"));
      return;
    }
    next();
  };
}
