import { Readable } from "node:stream";
import mongoose, { Types } from "mongoose";
import { UPLOADS_BUCKET } from "../database/registry.js";

/**
 * Dónde viven los bytes de los archivos (ADR-12). Implementación inicial en GridFS; si se decide
 * otro proveedor (P-17) se cambia aquí sin tocar los servicios.
 * GridFS no participa en transacciones: primero se guardan los bytes y después los metadatos.
 */
export interface FileStorage {
  save(bytes: Buffer, contentType: string): Promise<Types.ObjectId>;
  open(key: Types.ObjectId): Readable;
}

export function gridFsStorage(): FileStorage {
  const bucket = () => {
    const database = mongoose.connection.db;
    if (!database) throw new Error("MongoDB database connection is unavailable");
    return new mongoose.mongo.GridFSBucket(database, { bucketName: UPLOADS_BUCKET });
  };
  return {
    save(bytes, contentType) {
      return new Promise((resolve, reject) => {
        const id = new Types.ObjectId();
        const upload = bucket().openUploadStreamWithId(id, id.toString(), { metadata: { contentType } });
        upload.once("finish", () => resolve(id));
        upload.once("error", reject);
        upload.end(bytes);
      });
    },
    open(key) {
      return bucket().openDownloadStream(key) as unknown as Readable;
    }
  };
}
