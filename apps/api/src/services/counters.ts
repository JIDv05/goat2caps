import type { ClientSession } from "mongoose";
import { CounterModel } from "../models/index.js";

/**
 * Siguiente código de negocio legible e irrepetible, p. ej. `nextCode("PED", { yearly: true })`
 * → "PED-2026-000045". El incremento es atómico; dentro de una transacción, un código usado por
 * una operación que falla no se pierde (se revierte con ella).
 */
export async function nextCode(
  prefix: string,
  options: { yearly?: boolean; digits?: number; session?: ClientSession; now?: Date } = {}
): Promise<string> {
  if (!/^[A-Z]{2,5}$/.test(prefix)) throw new Error("Invalid code prefix");
  const year = (options.now ?? new Date()).getUTCFullYear();
  const id = options.yearly ? `${prefix}:${year}` : prefix;
  const counter = await CounterModel.findOneAndUpdate(
    { _id: id },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, ...(options.session ? { session: options.session } : {}) }
  );
  if (!counter) throw new Error("Counter could not be incremented");
  const number = String(counter.seq).padStart(options.digits ?? 6, "0");
  return options.yearly ? `${prefix}-${year}-${number}` : `${prefix}-${number}`;
}
