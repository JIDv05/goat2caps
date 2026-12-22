import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { loadEnvironment, type Environment } from "../../src/config/env.js";
import { CONNECTION_OPTIONS, requireDatabase } from "../../src/database/connection.js";
import { migrateDatabase } from "../../src/database/setup.js";
import { setLogLevel } from "../../src/logger.js";

/**
 * Replica set efímero (las transacciones son reales) y entorno de prueba explícito: las pruebas
 * nunca leen .env ni se conectan a Atlas (patrón de Betech).
 */
export async function startTestDatabase(options: { migrate?: boolean; overrides?: Record<string, string> } = {}) {
  const replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  setLogLevel("silent");
  try {
    const environment: Environment = loadEnvironment({
      MONGODB_URI: replicaSet.getUri("goat2caps_test"),
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      ALLOWED_ORIGINS: "http://localhost:5173",
      SESSION_COOKIE_SECURE: "false",
      ...options.overrides
    });
    await mongoose.connect(environment.MONGODB_URI, { ...CONNECTION_OPTIONS, autoIndex: false, autoCreate: false });
    if (options.migrate ?? true) await migrateDatabase(requireDatabase());
    return {
      environment,
      async reset() {
        const database = requireDatabase();
        for (const name of ["users", "sessions", "login_attempts", "audit_logs", "counters", "files", "uploads.files", "uploads.chunks", "brands", "categories", "products", "inventories", "inventory_movements", "suppliers", "customers", "orders", "payments", "financial_movements", "purchases", "deliveries", "expenses"]) {
          await database.collection(name).deleteMany({});
        }
        await database.collection("settings").deleteMany({ version: { $gt: 1 } });
        await database.collection("roles").deleteMany({ system: false });
      },
      async stop() {
        await mongoose.disconnect();
        await replicaSet.stop();
      }
    };
  } catch (error) {
    await mongoose.disconnect();
    await replicaSet.stop();
    throw error;
  }
}
