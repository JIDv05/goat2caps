import { Schema } from "mongoose";
import { PERMISSION_VALUES, type Permission } from "@goat2caps/shared";
import { defineModel } from "./model.js";

export interface RoleRecord {
  key: string;
  name: string;
  description: string;
  permissions: Permission[];
  system: boolean;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<RoleRecord>({
  key: { type: String, required: true, trim: true, lowercase: true, match: /^[a-z][a-z0-9-]{1,39}$/ },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
  description: { type: String, default: "", maxlength: 300 },
  permissions: { type: [{ type: String, enum: PERMISSION_VALUES }], default: [] },
  system: { type: Boolean, required: true, default: false },
  active: { type: Boolean, required: true, default: true }
}, { timestamps: true, collection: "roles", strict: "throw" });
roleSchema.index({ key: 1 }, { unique: true });

export const RoleModel = defineModel<RoleRecord>("Role", roleSchema);
