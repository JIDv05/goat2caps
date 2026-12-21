import { Schema } from "mongoose";
import { defineModel } from "./model.js";

/** Intentos fallidos por clave (hash de correo + IP) en ventanas fijas. */
export interface LoginAttemptRecord {
  keyHash: string;
  bucketStart: Date;
  count: number;
  expiresAt: Date;
}

const loginAttemptSchema = new Schema<LoginAttemptRecord>({
  keyHash: { type: String, required: true },
  bucketStart: { type: Date, required: true },
  count: { type: Number, required: true, min: 0 },
  expiresAt: { type: Date, required: true }
}, { collection: "login_attempts", versionKey: false, strict: "throw" });
loginAttemptSchema.index({ keyHash: 1, bucketStart: 1 }, { unique: true });
loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const LoginAttemptModel = defineModel<LoginAttemptRecord>("LoginAttempt", loginAttemptSchema);
