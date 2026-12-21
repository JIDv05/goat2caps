import type { ClientSession, Types } from "mongoose";
import { AuditLogModel } from "../models/index.js";

/** Quién hace la acción y desde qué petición. Lo arma el controlador. */
export interface Actor {
  userId: Types.ObjectId | null;
  roleKey: string | null;
  requestId: string | null;
  ip: string | null;
}

export const SYSTEM_ACTOR: Actor = { userId: null, roleKey: null, requestId: null, ip: null };

type AuditValue = Record<string, unknown> | null;

export interface AuditInput {
  action: string;
  entity: string;
  entityId?: Types.ObjectId | null;
  before?: AuditValue;
  after?: AuditValue;
  reason?: string | null;
}

const secretField = /(password|hash|token|secret|cookie|authorization|csrf)/i;

/**
 * Escribe una entrada de auditoría (solo inserción). Dentro de una transacción se pasa `session`
 * para que la auditoría se confirme o descarte junto con el cambio (patrón de Betech).
 */
export async function writeAudit(actor: Actor, input: AuditInput, session?: ClientSession): Promise<void> {
  await AuditLogModel.create([{
    occurredAt: new Date(),
    actorId: actor.userId,
    actorRoleKey: actor.roleKey,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId ?? null,
    before: sanitizeAuditValue(input.before ?? null),
    after: sanitizeAuditValue(input.after ?? null),
    reason: input.reason ?? null,
    requestId: actor.requestId,
    ip: actor.ip
  }], session ? { session } : {});
}

/** Quita cualquier campo con nombre de secreto, también en objetos anidados. */
export function sanitizeAuditValue(value: unknown): AuditValue {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) return { value: sanitizeNested(value) };
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !secretField.test(key))
      .map(([key, child]) => [key, sanitizeNested(child)])
  );
}

function sanitizeNested(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeNested);
  if (value && typeof value === "object" && !(value instanceof Date) && !isObjectId(value)) {
    return sanitizeAuditValue(value);
  }
  return value;
}

function isObjectId(value: object): boolean {
  return "_bsontype" in value && (value as { _bsontype?: string })._bsontype === "ObjectId";
}
