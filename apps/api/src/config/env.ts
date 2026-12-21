import { z } from "zod";

/**
 * Variables de entorno validadas al arrancar (patrón de Betech). Un valor inválido detiene el
 * proceso y solo se informa el nombre de la variable, nunca su valor.
 */
const environmentInputSchema = z.object({
  MONGODB_URI: z.string().min(1),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
  ALLOWED_ORIGINS: z.string()
    .default("http://localhost:5173,http://127.0.0.1:5173")
    .transform((value) => value.split(",").map((origin) => origin.trim()).filter(Boolean)),
  SESSION_COOKIE_NAME: z.string().regex(/^[A-Za-z0-9_-]+$/).default("goat2caps_session"),
  CSRF_COOKIE_NAME: z.string().regex(/^[A-Za-z0-9_-]+$/).default("goat2caps_csrf"),
  CSRF_HEADER_NAME: z.string().regex(/^[A-Za-z0-9-]+$/).default("X-CSRF-Token"),
  SESSION_COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  SESSION_COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  SESSION_ABSOLUTE_TIMEOUT_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  PUBLIC_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(10_000).default(120),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(50).default(5),
  LOGIN_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15)
}).transform((value) => ({
  ...value,
  SESSION_COOKIE_SECURE: value.SESSION_COOKIE_SECURE === undefined
    ? value.NODE_ENV === "production"
    : value.SESSION_COOKIE_SECURE === "true"
})).superRefine((value, context) => {
  for (const origin of value.ALLOWED_ORIGINS) {
    let valid = false;
    try {
      valid = new URL(origin).origin === origin;
    } catch {
      valid = false;
    }
    if (!valid) {
      context.addIssue({ code: "custom", path: ["ALLOWED_ORIGINS"], message: "Orígenes separados por comas, sin ruta" });
    }
  }
  if (value.NODE_ENV === "production" && !value.SESSION_COOKIE_SECURE) {
    context.addIssue({ code: "custom", path: ["SESSION_COOKIE_SECURE"], message: "En producción las cookies deben ser Secure" });
  }
  if (value.SESSION_COOKIE_SAME_SITE === "none" && !value.SESSION_COOKIE_SECURE) {
    context.addIssue({ code: "custom", path: ["SESSION_COOKIE_SAME_SITE"], message: "SameSite=None exige Secure" });
  }
});

export type Environment = z.infer<typeof environmentInputSchema>;

export class EnvironmentValidationError extends Error {
  constructor(readonly invalidVariables: string[]) {
    super(`Invalid environment configuration: ${invalidVariables.join(", ")}`);
    this.name = "EnvironmentValidationError";
  }
}

export function loadEnvironment(source: NodeJS.ProcessEnv = process.env): Environment {
  const result = environmentInputSchema.safeParse(source);
  if (!result.success) {
    throw new EnvironmentValidationError(Array.from(new Set(result.error.issues.map((issue) => issue.path.join(".")))));
  }
  return result.data;
}
