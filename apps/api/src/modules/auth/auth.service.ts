import { randomBytes } from "node:crypto";
import type { Environment } from "../../config/env.js";
import { inTransaction } from "../../database/transaction.js";
import { AppError } from "../../errors/app-error.js";
import { sessionTokenHash } from "../../middleware/authenticate.js";
import { RoleModel, SessionModel, UserModel } from "../../models/index.js";
import { createCsrfToken } from "../../security/cookies.js";
import { getDummyPasswordHash, hashPassword, verifyPassword } from "../../security/password.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { clearLoginAttempts, registerLoginAttempt } from "../../services/login-attempts.js";
import { toSessionUser } from "../views.js";

const invalidCredentials = () => new AppError(401, "INVALID_CREDENTIALS", "Correo o contraseña incorrectos");

export interface NewSession {
  sessionToken: string;
  csrfToken: string;
  absoluteExpiresAt: Date;
}

function newSessionCredentials(environment: Environment, now = new Date()) {
  const sessionToken = randomBytes(32).toString("base64url");
  const absoluteExpiresAt = new Date(now.getTime() + environment.SESSION_ABSOLUTE_TIMEOUT_HOURS * 3_600_000);
  const idle = new Date(now.getTime() + environment.SESSION_IDLE_TIMEOUT_MINUTES * 60_000);
  return {
    sessionToken,
    tokenHash: sessionTokenHash(sessionToken),
    csrfToken: createCsrfToken(),
    now,
    absoluteExpiresAt,
    expiresAt: idle < absoluteExpiresAt ? idle : absoluteExpiresAt
  };
}

/**
 * Inicio de sesión (adaptado de Betech): límite por correo + IP, comparación contra un hash
 * ficticio cuando el usuario no existe (mismo tiempo de respuesta), sesión y auditoría en una
 * transacción.
 */
export async function login(environment: Environment, email: string, password: string, actor: Actor) {
  const attempt = await registerLoginAttempt(email, actor.ip ?? "unknown", environment.LOGIN_WINDOW_MINUTES);
  if (attempt.count > environment.LOGIN_MAX_ATTEMPTS) {
    await writeAudit(actor, { action: "auth.login_blocked", entity: "auth", after: { result: "blocked" } });
    throw new AppError(429, "LOGIN_TEMPORARILY_BLOCKED", "Demasiados intentos. Intenta de nuevo más tarde", {
      retryAfterMinutes: environment.LOGIN_WINDOW_MINUTES
    });
  }

  const user = await UserModel.findOne({ email }).select("+passwordHash");
  const verification = await verifyPassword(password, user?.passwordHash ?? await getDummyPasswordHash());
  if (!user || !user.active || !verification.valid) {
    await writeAudit(actor, { action: "auth.login_failed", entity: "auth", after: { result: "rejected" } });
    throw invalidCredentials();
  }
  const role = await RoleModel.findById(user.roleId);
  if (!role) throw invalidCredentials();

  const replacementHash = verification.needsRehash ? await hashPassword(password) : null;
  const credentials = newSessionCredentials(environment);
  await inTransaction(async (session) => {
    const update: Record<string, unknown> = { lastLoginAt: credentials.now };
    if (replacementHash) update.passwordHash = replacementHash;
    const changed = await UserModel.updateOne(
      { _id: user._id, active: true, passwordHash: user.passwordHash },
      { $set: update },
      { session }
    );
    if (changed.matchedCount !== 1) throw invalidCredentials();
    const [created] = await SessionModel.create([{
      userId: user._id,
      tokenHash: credentials.tokenHash,
      csrfToken: credentials.csrfToken,
      lastActivityAt: credentials.now,
      absoluteExpiresAt: credentials.absoluteExpiresAt,
      expiresAt: credentials.expiresAt
    }], { session });
    await writeAudit({ ...actor, userId: user._id, roleKey: role.key }, {
      action: "auth.login_succeeded", entity: "session", entityId: created?._id ?? null, after: { result: "accepted" }
    }, session);
    await clearLoginAttempts(attempt.bucket, session);
  });

  return {
    user: toSessionUser(user, role),
    session: {
      sessionToken: credentials.sessionToken,
      csrfToken: credentials.csrfToken,
      absoluteExpiresAt: credentials.absoluteExpiresAt
    } satisfies NewSession
  };
}

export async function logout(sessionId: string, actor: Actor): Promise<void> {
  await inTransaction(async (session) => {
    await SessionModel.deleteOne({ _id: sessionId }, { session });
    await writeAudit(actor, { action: "auth.logout", entity: "session" }, session);
  });
}

/**
 * Cambio de contraseña: verifica la actual, revoca TODAS las sesiones del usuario y abre una
 * nueva para quien la cambió (Betech).
 */
export async function changePassword(
  environment: Environment,
  userId: string,
  currentPassword: string,
  newPassword: string,
  actor: Actor
) {
  const user = await UserModel.findById(userId).select("+passwordHash");
  if (!user || !user.active) throw new AppError(401, "UNAUTHENTICATED", "La sesión ya no es válida");
  const verification = await verifyPassword(currentPassword, user.passwordHash);
  if (!verification.valid) throw new AppError(400, "INVALID_CURRENT_PASSWORD", "La contraseña actual no es correcta");
  const role = await RoleModel.findById(user.roleId);
  if (!role) throw new AppError(401, "UNAUTHENTICATED", "La sesión ya no es válida");

  const newHash = await hashPassword(newPassword);
  const credentials = newSessionCredentials(environment);
  await inTransaction(async (session) => {
    const changed = await UserModel.updateOne(
      { _id: user._id, passwordHash: user.passwordHash },
      { $set: { passwordHash: newHash, mustChangePassword: false } },
      { session }
    );
    if (changed.matchedCount !== 1) throw new AppError(409, "PASSWORD_CHANGED_ELSEWHERE", "La contraseña cambió en otra sesión; vuelve a intentarlo");
    await SessionModel.deleteMany({ userId: user._id }, { session });
    await SessionModel.create([{
      userId: user._id,
      tokenHash: credentials.tokenHash,
      csrfToken: credentials.csrfToken,
      lastActivityAt: credentials.now,
      absoluteExpiresAt: credentials.absoluteExpiresAt,
      expiresAt: credentials.expiresAt
    }], { session });
    await writeAudit(actor, { action: "auth.password_changed", entity: "user", entityId: user._id }, session);
  });
  user.mustChangePassword = false;
  return {
    user: toSessionUser(user, role),
    session: { sessionToken: credentials.sessionToken, csrfToken: credentials.csrfToken, absoluteExpiresAt: credentials.absoluteExpiresAt }
  };
}

/** Token CSRF para el formulario de login (antes de tener sesión) o el de la sesión actual. */
export async function csrfTokenFor(rawSessionToken: string | undefined): Promise<string> {
  if (rawSessionToken) {
    const now = new Date();
    const session = await SessionModel.findOne({
      tokenHash: sessionTokenHash(rawSessionToken),
      expiresAt: { $gt: now },
      absoluteExpiresAt: { $gt: now }
    }).select("+csrfToken");
    if (session) return session.csrfToken;
  }
  return createCsrfToken();
}
