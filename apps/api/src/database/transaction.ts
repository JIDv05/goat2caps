import mongoose, { type ClientSession } from "mongoose";

/**
 * Ejecuta una operación multidocumento en una transacción (requiere replica set).
 * `withTransaction` reintenta los errores transitorios; snapshot + majority como en Betech.
 */
export async function inTransaction<T>(operation: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await operation(session);
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    return result as T;
  } finally {
    await session.endSession();
  }
}
