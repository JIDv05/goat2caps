/**
 * Logs estructurados en JSON (patrón de Betech) con nivel configurable. Se redactan campos
 * sensibles y URIs de MongoDB; nunca se registran mensajes de error internos ni datos personales.
 */
type LogRecord = Record<string, unknown>;
export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const order: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
let currentLevel: LogLevel = "info";

const sensitiveFieldPattern = /password|hash|token|secret|uri|cookie|authorization|email|phone/i;
const mongodbUriPattern = /mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi;

export function setLogLevel(level: LogLevel): void {
  currentLevel = level;
}

export function logInfo(record: LogRecord): void {
  if (order[currentLevel] <= order.info) console.info(JSON.stringify(redact({ level: "info", ...record })));
}

export function logWarn(record: LogRecord): void {
  if (order[currentLevel] <= order.warn) console.warn(JSON.stringify(redact({ level: "warn", ...record })));
}

export function logError(record: LogRecord): void {
  if (order[currentLevel] <= order.error) console.error(JSON.stringify(redact({ level: "error", ...record })));
}

function redact(value: unknown, key?: string): unknown {
  if (key && sensitiveFieldPattern.test(key)) return "[REDACTED]";
  if (typeof value === "string") return value.replace(mongodbUriPattern, "[REDACTED_MONGODB_URI]");
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, redact(item, field)]));
  }
  return value;
}
