import { Schema, type Types } from "mongoose";
import { appendOnly } from "./append-only.js";
import { defineModel } from "./model.js";

export interface AuditLogRecord {
  occurredAt: Date;
  actorId: Types.ObjectId | null;
  actorRoleKey: string | null;
  action: string;
  entity: string;
  entityId: Types.ObjectId | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  requestId: string | null;
  ip: string | null;
}

const auditLogSchema = new Schema<AuditLogRecord>({
  occurredAt: { type: Date, required: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  actorRoleKey: { type: String, default: null },
  action: { type: String, required: true, match: /^[a-z_]+\.[a-z_]+$/ },
  entity: { type: String, required: true, maxlength: 40 },
  entityId: { type: Schema.Types.ObjectId, default: null },
  before: { type: Schema.Types.Mixed, default: null },
  after: { type: Schema.Types.Mixed, default: null },
  reason: { type: String, default: null, maxlength: 300 },
  requestId: { type: String, default: null, maxlength: 64 },
  ip: { type: String, default: null, maxlength: 64 }
}, { collection: "audit_logs", versionKey: false, strict: "throw" });
auditLogSchema.index({ entity: 1, entityId: 1, occurredAt: -1 });
auditLogSchema.index({ actorId: 1, occurredAt: -1 });
auditLogSchema.index({ action: 1, occurredAt: -1 });
auditLogSchema.index({ occurredAt: -1 });
appendOnly(auditLogSchema, "Audit log");

export const AuditLogModel = defineModel<AuditLogRecord>("AuditLog", auditLogSchema);
