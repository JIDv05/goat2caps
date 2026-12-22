import { Schema, type Types } from "mongoose";
import { FILE_KINDS, PROOF_TYPES, type FileKind, type StoredFileType } from "@goat2caps/shared";
import { defineModel } from "./model.js";

/** Metadatos de un archivo; los bytes viven en GridFS (bucket `uploads`) — ADR-12. Inmutable. */
export interface FileRecord {
  kind: FileKind;
  contentType: StoredFileType;
  sizeBytes: number;
  sha256: string;
  storage: "GRIDFS";
  storageKey: Types.ObjectId;
  public: boolean;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
}

const fileSchema = new Schema<FileRecord>({
  kind: { type: String, enum: FILE_KINDS, required: true },
  contentType: { type: String, enum: PROOF_TYPES, required: true },
  sizeBytes: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  storage: { type: String, enum: ["GRIDFS"], required: true },
  storageKey: { type: Schema.Types.ObjectId, required: true },
  public: { type: Boolean, required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "files", versionKey: false, strict: "throw" });
fileSchema.index({ sha256: 1, kind: 1 });
fileSchema.index({ kind: 1, createdAt: -1 });

export const FileModel = defineModel<FileRecord>("File", fileSchema);
