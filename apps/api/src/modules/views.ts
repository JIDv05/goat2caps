import type { HydratedDocument } from "mongoose";
import type { SessionUser } from "@goat2caps/shared";
import type { RoleRecord, UserRecord } from "../models/index.js";

/** Forma pública del usuario autenticado (sin hash ni datos internos). */
export function toSessionUser(user: HydratedDocument<UserRecord>, role: HydratedDocument<RoleRecord>): SessionUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: { id: role._id.toString(), key: role.key, name: role.name },
    permissions: role.active ? [...role.permissions].sort() : [],
    mustChangePassword: user.mustChangePassword
  };
}
