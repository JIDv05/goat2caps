import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
import type { HydratedDocument } from "mongoose";
import type { Permission } from "@goat2caps/shared";
import type { Environment } from "../config/env.js";
import { AppError } from "../errors/app-error.js";
import { RoleModel, SessionModel, UserModel, type RoleRecord, type SessionRecord, type UserRecord } from "../models/index.js";
import { clearSessionCookies, readCookie } from "../security/cookies.js";
import type { Actor } from "../services/audit.js";

export interface AuthContext {
  user: HydratedDocument<UserRecord>;
  role: HydratedDocument<RoleRecord>;
  session: HydratedDocument<SessionRecord>;
  /** Permisos efectivos (un rol inactivo no concede ninguno). */
  permissions: ReadonlySet<Permission>;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function sessionTokenHash(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Valida la cookie de sesión (adaptado de Betech): busca por hash, aplica expiración por
 * inactividad y absoluta, rechaza usuarios inactivos y carga el rol con sus permisos en cada
 * petición, de modo que quitar un permiso tiene efecto inmediato.
 */
export function createAuthentication(environment: Environment): RequestHandler {
  return async (request, response, next) => {
    const unauthenticated = (message: string) => {
      clearSessionCookies(response, environment);
      return new AppError(401, "UNAUTHENTICATED", message);
    };
    const rawToken = readCookie(request, environment.SESSION_COOKIE_NAME);
    if (!rawToken) throw new AppError(401, "UNAUTHENTICATED", "Inicia sesión para continuar");

    const now = new Date();
    const session = await SessionModel.findOne({ tokenHash: sessionTokenHash(rawToken) }).select("+csrfToken");
    if (!session || session.expiresAt <= now || session.absoluteExpiresAt <= now) {
      if (session) await SessionModel.deleteOne({ _id: session._id });
      throw unauthenticated("La sesión ya no es válida");
    }

    const user = await UserModel.findById(session.userId);
    if (!user || !user.active) {
      await SessionModel.deleteMany({ userId: session.userId });
      throw unauthenticated("La sesión ya no es válida");
    }
    const role = await RoleModel.findById(user.roleId);
    if (!role) throw unauthenticated("La sesión ya no es válida");

    const idleExpiry = new Date(now.getTime() + environment.SESSION_IDLE_TIMEOUT_MINUTES * 60_000);
    const expiresAt = idleExpiry < session.absoluteExpiresAt ? idleExpiry : session.absoluteExpiresAt;
    const update = await SessionModel.updateOne(
      { _id: session._id, expiresAt: { $gt: now } },
      { $set: { lastActivityAt: now, expiresAt } }
    );
    if (update.matchedCount !== 1) throw unauthenticated("La sesión ya no es válida");

    request.auth = {
      user,
      role,
      session,
      permissions: new Set(role.active ? role.permissions : [])
    };
    next();
  };
}

export function requireAuth(request: Request): AuthContext {
  if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "Inicia sesión para continuar");
  return request.auth;
}

/** Contexto del actor para auditoría y servicios. */
export function actorOf(request: Request): Actor {
  const auth = request.auth;
  return {
    userId: auth?.user._id ?? null,
    roleKey: auth?.role.key ?? null,
    requestId: request.requestId ?? null,
    ip: request.ip ?? null
  };
}

/** Mientras la contraseña sea temporal, solo se permite cambiarla y cerrar sesión. */
export const requirePasswordChangeComplete: RequestHandler = (request, _response, next) => {
  if (request.auth?.user.mustChangePassword) {
    next(new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Cambia tu contraseña temporal para continuar"));
    return;
  }
  next();
};
