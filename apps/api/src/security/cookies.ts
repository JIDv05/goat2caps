// Reutilizado de Betech (apps/api/src/security/cookies.ts): cookies de sesión y CSRF de doble envío.
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { Environment } from "../config/env.js";
import { AppError } from "../errors/app-error.js";

const PRE_AUTH_CSRF_MAX_AGE_SECONDS = 15 * 60;

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.get("Cookie");
  if (!header) {
    return undefined;
  }

  for (const pair of header.split(";")) {
    const separator = pair.indexOf("=");
    if (separator < 0 || pair.slice(0, separator).trim() !== name) {
      continue;
    }
    try {
      return decodeURIComponent(pair.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function createCsrfToken(): string {
  return randomBytes(32).toString("base64url");
}

export function setCsrfCookie(response: Response, environment: Environment, token: string): void {
  response.append("Set-Cookie", serializeCookie(
    environment.CSRF_COOKIE_NAME,
    token,
    environment,
    PRE_AUTH_CSRF_MAX_AGE_SECONDS
  ));
}

export function setSessionCookies(
  response: Response,
  environment: Environment,
  sessionToken: string,
  csrfToken: string,
  absoluteExpiresAt: Date
): void {
  const maxAgeSeconds = Math.max(0, Math.floor((absoluteExpiresAt.getTime() - Date.now()) / 1000));
  response.append("Set-Cookie", serializeCookie(
    environment.SESSION_COOKIE_NAME,
    sessionToken,
    environment,
    maxAgeSeconds,
    true
  ));
  response.append("Set-Cookie", serializeCookie(
    environment.CSRF_COOKIE_NAME,
    csrfToken,
    environment,
    maxAgeSeconds
  ));
}

export function clearSessionCookies(response: Response, environment: Environment): void {
  response.append("Set-Cookie", clearCookie(environment.SESSION_COOKIE_NAME, environment, true));
  response.append("Set-Cookie", clearCookie(environment.CSRF_COOKIE_NAME, environment));
}

export function verifyDoubleSubmitCsrf(request: Request, environment: Environment): void {
  const cookieToken = readCookie(request, environment.CSRF_COOKIE_NAME);
  const headerToken = request.get(environment.CSRF_HEADER_NAME);
  if (!cookieToken || !headerToken || !constantTimeStringEqual(cookieToken, headerToken)) {
    throw new AppError(403, "CSRF_REJECTED", "La solicitud no superó la validación CSRF");
  }
}

export function constantTimeStringEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function serializeCookie(
  name: string,
  value: string,
  environment: Environment,
  maxAgeSeconds: number,
  httpOnly = true
): string {
  const sameSite = environment.SESSION_COOKIE_SAME_SITE[0]?.toUpperCase()
    + environment.SESSION_COOKIE_SAME_SITE.slice(1);
  const attributes = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `SameSite=${sameSite}`,
    `Max-Age=${maxAgeSeconds}`
  ];
  if (httpOnly) {
    attributes.push("HttpOnly");
  }
  if (environment.SESSION_COOKIE_SECURE) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}

function clearCookie(name: string, environment: Environment, httpOnly = true): string {
  return serializeCookie(name, "", environment, 0, httpOnly) + "; Expires=Thu, 01 Jan 1970 00:00:00 GMT";
}
