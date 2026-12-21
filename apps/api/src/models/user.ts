import { Schema, type Types } from "mongoose";
import { defineModel } from "./model.js";

export interface UserRecord {
  name: string;
  email: string;
  passwordHash: string;
  roleId: Types.ObjectId;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  roleId: { type: Schema.Types.ObjectId, ref: "Role", required: true },
  active: { type: Boolean, required: true, default: true },
  mustChangePassword: { type: Boolean, required: true, default: true },
  lastLoginAt: { type: Date, default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true, collection: "users", strict: "throw" });
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ roleId: 1, active: 1 });

export const UserModel = defineModel<UserRecord>("User", userSchema);
