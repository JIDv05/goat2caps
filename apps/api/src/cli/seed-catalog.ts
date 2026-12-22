import { seedCatalog } from "../services/catalog-seed.js";
import { runCli } from "./run.js";

// npm run seed:catalog — categorías y marcas iniciales; idempotente.
await runCli("seed:catalog", async () => {
  const result = await seedCatalog();
  return `Listo: ${result.categories} categoría(s) y ${result.brands} marca(s) nuevas.`;
});
