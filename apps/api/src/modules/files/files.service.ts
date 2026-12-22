import { createHash } from "node:crypto";
import { FILE_RULES, sniffFileType, type FileKind, type FileView } from "@goat2caps/shared";
import type { Types } from "mongoose";
import { AppError, notFound } from "../../errors/app-error.js";
import { FileModel, type FileRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";
import { gridFsStorage, type FileStorage } from "../../services/file-storage.js";

let storage: FileStorage = gridFsStorage();

/** Solo para pruebas. */
export function setFileStorage(next: FileStorage): void {
  storage = next;
}

export function fileUrl(file: { _id: Types.ObjectId; public: boolean }): string {
  return file.public ? `/api/public/files/${file._id.toString()}` : `/api/admin/files/${file._id.toString()}`;
}

export function toFileView(file: FileRecord & { _id: Types.ObjectId }): FileView {
  return { id: file._id.toString(), kind: file.kind, contentType: file.contentType, sizeBytes: file.sizeBytes, url: fileUrl(file) };
}

/**
 * Guarda un archivo validando su tipo real (por firma) y su tamaño según la clase. Un archivo
 * idéntico (mismo hash y clase) se reutiliza en lugar de duplicarse.
 */
export async function uploadFile(kind: FileKind, bytes: Buffer, actor: Actor): Promise<FileView> {
  const rule = FILE_RULES[kind];
  if (bytes.length === 0) throw new AppError(400, "EMPTY_FILE", "El archivo está vacío");
  if (bytes.length > rule.maxBytes) {
    throw new AppError(413, "FILE_TOO_LARGE", `El archivo supera ${Math.round(rule.maxBytes / 1024 / 1024)} MB`);
  }
  const contentType = sniffFileType(bytes);
  if (!contentType || !rule.types.includes(contentType)) {
    throw new AppError(415, "UNSUPPORTED_FILE", rule.types.includes("application/pdf")
      ? "Sube una imagen JPG, PNG o WebP, o un PDF"
      : "Sube una imagen JPG, PNG o WebP");
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const existing = await FileModel.findOne({ sha256, kind }).lean();
  if (existing) return toFileView(existing);

  const storageKey = await storage.save(bytes, contentType);
  const file = await FileModel.create({
    kind, contentType, sizeBytes: bytes.length, sha256, storage: "GRIDFS", storageKey, public: rule.public,
    uploadedBy: actor.userId
  });
  await writeAudit(actor, { action: "file.uploaded", entity: "file", entityId: file._id, after: { kind, contentType, sizeBytes: bytes.length } });
  return toFileView(file.toObject());
}

/** Abre un archivo para descargarlo. `publicOnly` limita a archivos públicos (fotos de producto, logos). */
export async function openFile(id: string, options: { publicOnly: boolean; kinds?: readonly FileKind[] }) {
  const file = await FileModel.findById(id).lean();
  if (!file || (options.publicOnly && !file.public) || (options.kinds && !options.kinds.includes(file.kind))) {
    throw notFound("El archivo no existe");
  }
  return { file, stream: storage.open(file.storageKey) };
}

/** Comprueba que los archivos existan y sean de la clase esperada (p. ej. fotos de un producto). */
export async function assertFilesOfKind(ids: readonly string[], kind: FileKind): Promise<void> {
  if (ids.length === 0) return;
  const unique = Array.from(new Set(ids));
  const count = await FileModel.countDocuments({ _id: { $in: unique }, kind });
  if (count !== unique.length) throw new AppError(400, "INVALID_FILE_REFERENCE", "Alguna foto no existe o no es una imagen válida");
}
