import { resetAdminPassword } from "../services/bootstrap.js";
import { readSecret, readValue } from "./prompts.js";
import { runCli } from "./run.js";

// npm run reset-admin — asigna una contraseña temporal, obliga a cambiarla y cierra sesiones.
await runCli("reset-admin", async () => {
  const email = await readValue("Correo del administrador: ");
  const temporaryPassword = await readSecret("Contraseña temporal (mínimo 12 caracteres): ");
  await resetAdminPassword({ email, temporaryPassword });
  return "Contraseña temporal asignada; se pedirá cambiarla al entrar.";
});
