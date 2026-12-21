import { z } from "zod";
import { ObjectIdSchema, PageQuerySchema } from "./common.js";

export const ListAuditQuerySchema = PageQuerySchema.extend({
  entity: z.string().trim().max(40).optional(),
  entityId: ObjectIdSchema.optional(),
  actorId: ObjectIdSchema.optional(),
  action: z.string().trim().max(60).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional()
});

export interface AuditView {
  id: string;
  occurredAt: string;
  actor: { id: string; name: string } | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  requestId: string | null;
}
