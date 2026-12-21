import { createInitialAdmin } from "../services/bootstrap.js";
import { AppError } from "../errors/app-error.js";
import { readSecret, readValue } from "./prompts.js";
import { runCli } from "./run.js";

// npm run create-admin — solo si aún no hay un administrador activo. La contraseña nunca se lee
// de variables de entorno ni de argumentos.
await runCli("create-admin", async () => {
  const name = await readValue("Nombre: ", process.env.INITIAL_ADMIN_NAME);
  const email = await readValue("Correo: ", process.env.INITIAL_ADMIN_EMAIL);
  const password = await readSecret("Contraseña (mínimo 12 caracteres): ");
  const confirmation = await readSecret("Repite la contraseña: ");
  if (password !== confirmation) throw new AppError(400, "PASSWORD_MISMATCH", "Las contraseñas no coinciden; no se creó nada");
  const admin = await createInitialAdmin({ name, email, password });
  return `Administrador creado (${admin.email}).`;
});
