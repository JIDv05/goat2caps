import { createHash } from "node:crypto";
import type { ClientSession } from "mongoose";
import { LoginAttemptModel } from "../models/index.js";

/** Límite de intentos por correo + IP en ventanas fijas (adaptado de Betech). */
export interface LoginAttemptBucket {
  keyHash: string;
  bucketStart: Date;
}

export async function registerLoginAttempt(
  email: string,
  ip: string,
  windowMinutes: number
): Promise<{ bucket: LoginAttemptBucket; count: number }> {
  const windowMs = windowMinutes * 60_000;
  const now = Date.now();
  const bucketStart = new Date(Math.floor(now / windowMs) * windowMs);
  const bucket = {
    keyHash: createHash("sha256").update(`${email}\0${ip}`).digest("hex"),
    bucketStart
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const record = await LoginAttemptModel.findOneAndUpdate(
        bucket,
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(bucketStart.getTime() + windowMs + 60_000) } },
        { new: true, upsert: true }
      );
      if (record) return { bucket, count: record.count };
    } catch (error) {
      // Dos peticiones simultáneas pueden chocar en el upsert: se reintenta una vez.
      const duplicate = typeof error === "object" && error !== null && "code" in error && error.code === 11000;
      if (!duplicate || attempt > 0) throw error;
    }
  }
  throw new Error("Login attempt bucket could not be updated");
}

export async function clearLoginAttempts(bucket: LoginAttemptBucket, session?: ClientSession): Promise<void> {
  await LoginAttemptModel.deleteOne(bucket, session ? { session } : {});
}
