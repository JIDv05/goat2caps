import type { Model } from "mongoose";
import {
  AuditLogModel, BrandModel, CategoryModel, CounterModel, FileModel, InventoryModel, InventoryMovementModel,
  LoginAttemptModel, ProductModel, RoleModel, SessionModel, SettingModel, UserModel, SupplierModel, CustomerModel
} from "../models/index.js";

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

// Cada etapa añade aquí sus modelos.
export const REGISTERED_MODELS: ReadonlyArray<Model<any>> = [
  // Etapa 2: identidad, configuración y auditoría
  RoleModel, UserModel, SessionModel, LoginAttemptModel, CounterModel, SettingModel, AuditLogModel,
  // Etapa 3: archivos, catálogo e inventario
  FileModel, BrandModel, CategoryModel, ProductModel, InventoryModel, InventoryMovementModel,
  // Etapa 3: proveedores y clientes
  SupplierModel, CustomerModel
];

/** Bucket de GridFS para los bytes de archivos (los metadatos están en `files`). */
export const UPLOADS_BUCKET = "uploads";

/** Índices sin los cuales la API no debe arrancar (unicidad, TTL de sesiones). */
export const CRITICAL_INDEXES: ReadonlyArray<{ collection: string; key: Record<string, 1 | -1> }> = [
  { collection: "users", key: { email: 1 } },
  { collection: "roles", key: { key: 1 } },
  { collection: "sessions", key: { tokenHash: 1 } },
  { collection: "sessions", key: { expiresAt: 1 } },
  { collection: "login_attempts", key: { keyHash: 1, bucketStart: 1 } },
  { collection: "settings", key: { version: 1 } },
  { collection: "brands", key: { nameKey: 1 } },
  { collection: "categories", key: { nameKey: 1 } },
  { collection: "products", key: { code: 1 } },
  { collection: "products", key: { slug: 1 } },
  { collection: "inventories", key: { productId: 1, variantId: 1 } },
  { collection: "inventory_movements", key: { idempotencyKey: 1 } },
  { collection: "suppliers", key: { code: 1 } },
  { collection: "suppliers", key: { nameKey: 1 } },
  { collection: "customers", key: { code: 1 } }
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
  },
  {
    collection: "products",
    title: "G2CProductV1",
    schema: {
      bsonType: "object",
      required: ["code", "slug", "name", "brandId", "categoryIds", "priceCents", "published", "active"],
      properties: {
        code: { bsonType: "string", pattern: "^PRD-[0-9]{6,}$" },
        priceCents: { bsonType: "long", minimum: 1 },
        brandId: { bsonType: "objectId" },
        categoryIds: { bsonType: "array", minItems: 1, maxItems: 5, items: { bsonType: "objectId" } }
      }
    }
  },
  {
    collection: "inventories",
    title: "G2CInventoryV1",
    schema: {
      bsonType: "object",
      required: ["productId", "available", "reserved"],
      properties: {
        productId: { bsonType: "objectId" },
        available: { bsonType: ["int", "long", "double"], minimum: 0 },
        reserved: { bsonType: ["int", "long", "double"], minimum: 0 }
      }
    }
  },
  {
    collection: "inventory_movements",
    title: "G2CInventoryMovementV1",
    schema: {
      bsonType: "object",
      required: ["productId", "type", "quantity", "availableBefore", "availableAfter", "reservedBefore", "reservedAfter", "idempotencyKey"],
      properties: {
        type: { enum: ["ENTRY", "PURCHASE_RECEIPT", "RESERVE", "RELEASE", "SALE_OUT", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"] },
        quantity: { bsonType: ["int", "long", "double"], minimum: 1 },
        availableAfter: { bsonType: ["int", "long", "double"], minimum: 0 },
        reservedAfter: { bsonType: ["int", "long", "double"], minimum: 0 }
      }
    }
  }
];
