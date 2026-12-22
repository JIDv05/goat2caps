import mongoose from "mongoose";

/**
 * `useBigInt64`: los importes en centavos (`long`) se leen como `bigint` también en consultas
 * `lean` y agregaciones, nunca como `number` (ADR-07).
 */
export const CONNECTION_OPTIONS = { maxPoolSize: 10, useBigInt64: true } as const;

/**
 * La API se conecta sin crear índices ni colecciones (autoIndex/autoCreate desactivados): el DDL
 * se hace solo con `npm run db:migrate` y un usuario de mantenimiento (patrón de Betech).
 */
export async function connectDatabase(uri: string, options: { allowDdl?: boolean } = {}): Promise<typeof mongoose> {
  const allowDdl = options.allowDdl ?? false;
  await mongoose.connect(uri, { ...CONNECTION_OPTIONS, autoIndex: allowDdl, autoCreate: allowDdl });
  if (!mongoose.connection.db) throw new Error("MongoDB database connection is unavailable");
  return mongoose;
}

export function requireDatabase() {
  const database = mongoose.connection.db;
  if (!database) throw new Error("MongoDB database connection is unavailable");
  return database;
}
