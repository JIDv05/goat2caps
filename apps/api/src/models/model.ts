import mongoose, { type Model, type Schema } from "mongoose";

/** Registra un modelo una sola vez (las pruebas y el modo watch importan los archivos varias veces). */
export function defineModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}
