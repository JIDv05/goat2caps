import type { AuditView, Page } from "@goat2caps/shared";
import { Types } from "mongoose";
import { AuditLogModel, UserModel } from "../../models/index.js";

const TEGUCIGALPA_OFFSET = "-06:00";

export async function listAudit(query: {
  page: number; limit: number;
  entity?: string | undefined; entityId?: string | undefined; actorId?: string | undefined;
  action?: string | undefined; from?: string | undefined; to?: string | undefined;
}): Promise<Page<AuditView>> {
  const filter: Record<string, unknown> = {};
  if (query.entity) filter.entity = query.entity;
  if (query.entityId) filter.entityId = new Types.ObjectId(query.entityId);
  if (query.actorId) filter.actorId = new Types.ObjectId(query.actorId);
  if (query.action) filter.action = query.action;
  if (query.from || query.to) {
    // Los días se interpretan en hora de Honduras (UTC-6, sin horario de verano).
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = new Date(`${query.from}T00:00:00${TEGUCIGALPA_OFFSET}`);
    if (query.to) range.$lte = new Date(`${query.to}T23:59:59.999${TEGUCIGALPA_OFFSET}`);
    filter.occurredAt = range;
  }
  const [entries, total] = await Promise.all([
    AuditLogModel.find(filter).sort({ occurredAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    AuditLogModel.countDocuments(filter)
  ]);
  const actorIds = entries.map((entry) => entry.actorId).filter((id): id is Types.ObjectId => id !== null);
  const actors = await UserModel.find({ _id: { $in: actorIds } }).select("name").lean();
  const nameById = new Map(actors.map((actor) => [actor._id.toString(), actor.name]));
  return {
    items: entries.map((entry) => ({
      id: entry._id.toString(),
      occurredAt: entry.occurredAt.toISOString(),
      actor: entry.actorId ? { id: entry.actorId.toString(), name: nameById.get(entry.actorId.toString()) ?? "(usuario eliminado)" } : null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId?.toString() ?? null,
      before: entry.before,
      after: entry.after,
      reason: entry.reason,
      requestId: entry.requestId
    })),
    page: query.page,
    limit: query.limit,
    total
  };
}
