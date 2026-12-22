import { config } from "../config.js";

/** Error de la API con el código estable y el mensaje en español que devuelve el backend. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const UNAUTHORIZED_EVENT = "goat2caps:unauthorized";

let csrf: { token: string; header: string } | null = null;

/** Guarda el token CSRF que entrega la API al iniciar sesión o al pedir /auth/csrf. */
export function setCsrfToken(token: string, header = csrf?.header ?? "X-CSRF-Token"): void {
  csrf = { token, header };
}

export function clearCsrfToken(): void {
  csrf = null;
}

async function ensureCsrf(fetcher: typeof fetch): Promise<{ token: string; header: string }> {
  if (csrf) return csrf;
  const response = await fetcher(`${config.apiBaseUrl}/api/auth/csrf`, { credentials: "include" });
  const body = await response.json() as { data: { csrfToken: string; headerName: string } };
  csrf = { token: body.data.csrfToken, header: body.data.headerName };
  return csrf;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Cliente HTTP del panel: envía cookies, añade el CSRF en escrituras, desenvuelve `{ data }` y
 * convierte errores en `ApiError`. Un 401 avisa a la app para volver al login.
 */
export interface RequestOptions {
  /** Clave para que un reintento no repita la operación (entradas de stock, pagos…). */
  idempotencyKey?: string;
  /** Envía bytes tal cual (subida de archivos) en lugar de JSON. */
  binary?: Blob;
}

export async function api<T>(method: Method, path: string, body?: unknown, fetcher: typeof fetch = fetch, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.binary) headers["Content-Type"] = options.binary.type || "application/octet-stream";
  else if (body !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  if (method !== "GET") {
    const token = await ensureCsrf(fetcher);
    headers[token.header] = token.token;
  }
  const response = await fetcher(`${config.apiBaseUrl}${path}`, {
    method,
    credentials: "include",
    headers,
    ...(options.binary ? { body: options.binary } : body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null) as
    | { data?: T; error?: { code: string; message: string; details?: Record<string, unknown> } }
    | null;
  if (!response.ok) {
    const error = payload?.error;
    if (response.status === 401 && !path.startsWith("/api/auth/login")) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    if (error?.code === "CSRF_REJECTED") clearCsrfToken();
    throw new ApiError(response.status, error?.code ?? "HTTP_ERROR", error?.message ?? "No se pudo completar la solicitud", error?.details);
  }
  return payload?.data as T;
}

export const http = {
  get: <T>(path: string) => api<T>("GET", path),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => api<T>("POST", path, body ?? {}, fetch, options),
  upload: <T>(path: string, file: Blob) => api<T>("POST", path, undefined, fetch, { binary: file }),
  put: <T>(path: string, body: unknown) => api<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => api<T>("PATCH", path, body)
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.";
}
