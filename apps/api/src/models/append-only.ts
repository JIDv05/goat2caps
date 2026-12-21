import type { Schema } from "mongoose";

/**
 * Hace una colección de solo inserción a nivel de Mongoose (patrón de Betech). Además, el usuario
 * de base de datos de la API no debería tener permisos de modificación sobre estas colecciones.
 */
export function appendOnly(schema: Schema, label: string): void {
  const reject = () => {
    throw new Error(`${label} is append-only`);
  };
  schema.pre("save", function rejectUpdate() {
    if (!this.isNew) reject();
  });
  for (const operation of [
    "updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace",
    "deleteOne", "deleteMany", "findOneAndDelete"
  ] as const) {
    schema.pre(operation, { query: true, document: false }, reject);
  }
  schema.pre("deleteOne", { document: true, query: false }, reject);
}
