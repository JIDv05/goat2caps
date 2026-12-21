import type { Request } from "express";
import { Types } from "mongoose";
import { notFound } from "../errors/app-error.js";

/** Lee un ObjectId de la ruta; un valor mal formado responde 404 como uno inexistente. */
export function objectIdParam(request: Request, name: string, message = "No se encontró el recurso"): string {
  const value = String(request.params[name] ?? "");
  if (!Types.ObjectId.isValid(value) || new Types.ObjectId(value).toString() !== value.toLowerCase()) {
    throw notFound(message);
  }
  return value.toLowerCase();
}
