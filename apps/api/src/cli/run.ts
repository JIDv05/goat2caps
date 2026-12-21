import mongoose from "mongoose";
import { connectDatabase } from "../database/connection.js";
import { AppError } from "../errors/app-error.js";
import { PromptError } from "./prompts.js";

/**
 * Ejecuta un comando de mantenimiento conectado con permisos de DDL. Solo lee MONGODB_URI; los
 * errores se muestran por código, sin la URI ni mensajes internos.
 */
export async function runCli(name: string, task: () => Promise<string>): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error(`[${name}] Falta MONGODB_URI (usa un .env local o la variable del entorno).`);
    process.exitCode = 1;
    return;
  }
  try {
    await connectDatabase(uri, { allowDdl: true });
    console.info(`[${name}] ${await task()}`);
  } catch (error) {
    if (error instanceof AppError) console.error(`[${name}] ${error.message} (${error.code})`);
    else if (error instanceof PromptError) console.error(`[${name}] Entrada interactiva requerida (${error.code})`);
    else if (error && typeof error === "object" && "issues" in error) console.error(`[${name}] Datos inválidos: revisa nombre, correo y contraseña (mínimo 12 caracteres).`);
    else console.error(`[${name}] Falló (${error instanceof Error ? error.constructor.name : "UnknownError"}).`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
