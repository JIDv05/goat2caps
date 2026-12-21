import { pathToFileURL } from "node:url";
import type { Server } from "node:http";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { EnvironmentValidationError, loadEnvironment, type Environment } from "./config/env.js";
import { connectDatabase, requireDatabase } from "./database/connection.js";
import { assertDatabaseReady, DatabaseNotReadyError } from "./database/setup.js";
import { logError, logInfo, setLogLevel } from "./logger.js";

/** Arranque: valida entorno → conecta → verifica migración (sin DDL) → escucha. */
export async function startServer(environment?: Environment): Promise<Server> {
  const config = environment ?? loadEnvironment();
  setLogLevel(config.LOG_LEVEL);
  await connectDatabase(config.MONGODB_URI);
  await assertDatabaseReady(requireDatabase());
  const server = createApp(config).listen(config.PORT, config.HOST);
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  logInfo({ event: "server_started", host: config.HOST, port: config.PORT, environment: config.NODE_ENV });

  const shutdown = (signal: NodeJS.Signals) => {
    logInfo({ event: "server_stopping", signal });
    server.close(() => void mongoose.disconnect());
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch((error: unknown) => {
    const record: Record<string, unknown> = {
      event: "server_start_error",
      errorType: error instanceof Error ? error.constructor.name : "UnknownError"
    };
    if (error instanceof EnvironmentValidationError) record.invalidEnvironmentVariables = error.invalidVariables;
    if (error instanceof DatabaseNotReadyError) {
      record.missing = error.missing;
      record.hint = "Ejecuta npm run db:migrate con el usuario de mantenimiento";
    }
    logError(record);
    process.exitCode = 1;
    void mongoose.disconnect();
  });
}
