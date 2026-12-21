import { Schema, type Types } from "mongoose";
import { defineModel } from "./model.js";

/** Sesión opaca (Betech ADR-04): solo se guarda el SHA-256 del token. */
export interface SessionRecord {
  userId: Types.ObjectId;
  tokenHash: string;
  csrfToken: string;
  lastActivityAt: Date;
  absoluteExpiresAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

const sessionSchema = new Schema<SessionRecord>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  tokenHash: { type: String, required: true, select: false },
  csrfToken: { type: String, required: true, select: false },
  lastActivityAt: { type: Date, required: true },
  absoluteExpiresAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "sessions", strict: "throw" });
sessionSchema.index({ tokenHash: 1 }, { unique: true });
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = defineModel<SessionRecord>("Session", sessionSchema);
