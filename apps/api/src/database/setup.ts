import { PERMISSION_VALUES, PARTICIPANT_DEFAULT_PERMISSIONS, SYSTEM_ROLE_KEYS } from "@goat2caps/shared";
import type mongoose from "mongoose";
import { INITIAL_SETTINGS, RoleModel, SettingModel } from "../models/index.js";
import { CRITICAL_INDEXES, REGISTERED_MODELS, UPLOADS_BUCKET, VALIDATORS } from "./registry.js";

type Database = NonNullable<typeof mongoose.connection.db>;

export class DatabaseNotReadyError extends Error {
  constructor(readonly missing: string[]) {
    super(`Database is not migrated: ${missing.join(", ")}`);
    this.name = "DatabaseNotReadyError";
  }
}

/**
 * Prepara la base (idempotente). Requiere un usuario con `dbAdmin` (collMod/createIndexes):
 * solo lo ejecutan `db:migrate`, `create-admin` y las pruebas, nunca la API en ejecución.
 */
export async function migrateDatabase(database: Database): Promise<void> {
  const existing = new Set((await database.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name));
  for (const model of REGISTERED_MODELS) {
    const name = model.collection.collectionName;
    if (!existing.has(name)) {
      await database.createCollection(name);
      existing.add(name);
    }
  }
  for (const validator of VALIDATORS) {
    await database.command({
      collMod: validator.collection,
      validator: { $jsonSchema: { title: validator.title, ...validator.schema } },
      validationLevel: "strict",
      validationAction: "error"
    });
  }
  for (const model of REGISTERED_MODELS) {
    await model.createIndexes();
  }
  // Índices estándar de GridFS: así la API no necesita crearlos al subir el primer archivo.
  await database.collection(`${UPLOADS_BUCKET}.files`).createIndex({ filename: 1, uploadDate: 1 });
  await database.collection(`${UPLOADS_BUCKET}.chunks`).createIndex({ files_id: 1, n: 1 }, { unique: true });
  await seedSystemRoles();
  await seedInitialSettings();
  await assertDatabaseReady(database);
}

/** Roles de sistema: el administrador siempre tiene todos los permisos. */
async function seedSystemRoles(): Promise<void> {
  await RoleModel.updateOne(
    { key: SYSTEM_ROLE_KEYS.ADMIN },
    {
      $set: { permissions: [...PERMISSION_VALUES].sort(), system: true, active: true },
      $setOnInsert: { name: "Administrador", description: "Acceso completo al sistema" }
    },
    { upsert: true }
  );
  // El Participante se crea sin permisos (P-01); los que asigne el administrador no se tocan.
  await RoleModel.updateOne(
    { key: SYSTEM_ROLE_KEYS.PARTICIPANT },
    {
      $set: { system: true },
      $setOnInsert: {
        name: "Participante",
        description: "Permisos por definir (pendiente P-01)",
        permissions: [...PARTICIPANT_DEFAULT_PERMISSIONS],
        active: true
      }
    },
    { upsert: true }
  );
}

async function seedInitialSettings(): Promise<void> {
  const any = await SettingModel.exists({});
  if (!any) {
    await SettingModel.create({ version: 1, ...INITIAL_SETTINGS, createdBy: null });
  }
}

/** Verificación de solo lectura usada al arrancar la API. */
export async function assertDatabaseReady(database: Database): Promise<void> {
  const missing: string[] = [];
  const collections = await database.listCollections({}, { nameOnly: false }).toArray();
  const byName = new Map(collections.map((item) => [item.name, item]));

  for (const validator of VALIDATORS) {
    const info = byName.get(validator.collection) as { options?: { validator?: { $jsonSchema?: { title?: string } } } } | undefined;
    if (info?.options?.validator?.$jsonSchema?.title !== validator.title) {
      missing.push(`validator:${validator.title}`);
    }
  }
  for (const index of CRITICAL_INDEXES) {
    if (!byName.has(index.collection)) {
      missing.push(`index:${index.collection}`);
      continue;
    }
    const indexes = await database.collection(index.collection).indexes();
    const wanted = JSON.stringify(index.key);
    if (!indexes.some((item) => JSON.stringify(item.key) === wanted)) {
      missing.push(`index:${index.collection}:${Object.keys(index.key).join("_")}`);
    }
  }
  const adminRole = await database.collection("roles").findOne({ key: SYSTEM_ROLE_KEYS.ADMIN });
  if (!adminRole) missing.push("role:admin");

  if (missing.length > 0) throw new DatabaseNotReadyError(missing);
}
