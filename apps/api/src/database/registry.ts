import type { Model } from "mongoose";
import { AuditLogModel, CounterModel, LoginAttemptModel, RoleModel, SessionModel, SettingModel, UserModel } from "../models/index.js";

/**
 * Registro central de colecciones: qué modelos existen, qué índices únicos son críticos y qué
 * validadores `$jsonSchema` deben estar aplicados. Lo usan `db:migrate` (aplica) y el arranque
 * de la API (verifica, sin ejecutar DDL).
 */
export interface CollectionValidator {
  collection: string;
  /** Título versionado: si cambia el esquema, cambia el título y se vuelve a migrar. */
  title: string;
  schema: Record<string, unknown>;
}

// Modelos de la Etapa 2. Las etapas siguientes añaden los suyos aquí.
export const REGISTERED_MODELS: ReadonlyArray<Model<any>> = [
  RoleModel, UserModel, SessionModel, LoginAttemptModel, CounterModel, SettingModel, AuditLogModel
];

/** Índices sin los cuales la API no debe arrancar (unicidad, TTL de sesiones). */
export const CRITICAL_INDEXES: ReadonlyArray<{ collection: string; key: Record<string, 1 | -1> }> = [
  { collection: "users", key: { email: 1 } },
  { collection: "roles", key: { key: 1 } },
  { collection: "sessions", key: { tokenHash: 1 } },
  { collection: "sessions", key: { expiresAt: 1 } },
  { collection: "login_attempts", key: { keyHash: 1, bucketStart: 1 } },
  { collection: "settings", key: { version: 1 } }
];

export const VALIDATORS: ReadonlyArray<CollectionValidator> = [
  {
    collection: "audit_logs",
    title: "G2CAuditLogV1",
    schema: {
      bsonType: "object",
      required: ["occurredAt", "action", "entity"],
      properties: {
        occurredAt: { bsonType: "date" },
        action: { bsonType: "string", pattern: "^[a-z_]+\\.[a-z_]+$" },
        entity: { bsonType: "string", maxLength: 40 },
        actorId: { bsonType: ["objectId", "null"] },
        entityId: { bsonType: ["objectId", "null"] }
      }
    }
  },
  {
    collection: "settings",
    title: "G2CSettingV1",
    schema: {
      bsonType: "object",
      required: ["version", "defaultLeadTimeDays", "onDemandDepositBps"],
      properties: {
        version: { bsonType: ["int", "long", "double"], minimum: 1 },
        whatsappNumber: { bsonType: ["string", "null"], pattern: "^[0-9]{8,15}$" },
        defaultLeadTimeDays: { bsonType: ["int", "long", "double"], minimum: 1, maximum: 120 },
        onDemandDepositBps: { bsonType: ["int", "long", "double"], minimum: 0, maximum: 10000 }
      }
    }
  },
  {
    collection: "users",
    title: "G2CUserV1",
    schema: {
      bsonType: "object",
      required: ["name", "email", "passwordHash", "roleId", "active", "mustChangePassword"],
      properties: {
        email: { bsonType: "string", maxLength: 254 },
        passwordHash: { bsonType: "string", pattern: "^scrypt\\$v1\\$" },
        roleId: { bsonType: "objectId" },
        active: { bsonType: "bool" }
      }
    }
  }
];
