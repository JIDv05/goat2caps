import { requireDatabase } from "../database/connection.js";
import { migrateDatabase } from "../database/setup.js";
import { runCli } from "./run.js";

// npm run db:migrate — idempotente; requiere un usuario con readWrite + dbAdmin.
await runCli("db:migrate", async () => {
  await migrateDatabase(requireDatabase());
  return "Colecciones, validadores, índices, roles de sistema y configuración inicial listos.";
});
