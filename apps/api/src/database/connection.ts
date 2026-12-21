import mongoose from "mongoose";

/**
 * La API se conecta sin crear índices ni colecciones (autoIndex/autoCreate desactivados): el DDL
 * se hace solo con `npm run db:migrate` y un usuario de mantenimiento (patrón de Betech).
 */
export async function connectDatabase(uri: string, options: { allowDdl?: boolean } = {}): Promise<typeof mongoose> {
  const allowDdl = options.allowDdl ?? false;
  await mongoose.connect(uri, { autoIndex: allowDdl, autoCreate: allowDdl, maxPoolSize: 10 });
  if (!mongoose.connection.db) throw new Error("MongoDB database connection is unavailable");
  return mongoose;
}

export function requireDatabase() {
  const database = mongoose.connection.db;
  if (!database) throw new Error("MongoDB database connection is unavailable");
  return database;
}
