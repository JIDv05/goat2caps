import { Schema } from "mongoose";
import { defineModel } from "./model.js";

/** Contadores para códigos de negocio legibles (PED-2026-000045…). `_id` = "<serie>:<año>". */
export interface CounterRecord {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterRecord>({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, min: 0 }
}, { collection: "counters", versionKey: false, strict: "throw" });

export const CounterModel = defineModel<CounterRecord>("Counter", counterSchema);
