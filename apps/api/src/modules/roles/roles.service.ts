import { PERMISSION_VALUES, SYSTEM_ROLE_KEYS, type Permission, type RoleView } from "@goat2caps/shared";
import type { Types } from "mongoose";
import { inTransaction } from "../../database/transaction.js";
import { conflict, notFound } from "../../errors/app-error.js";
import { RoleModel, SessionModel, UserModel, type RoleRecord } from "../../models/index.js";
import { writeAudit, type Actor } from "../../services/audit.js";

type RoleLike = RoleRecord & { _id: Types.ObjectId };

function toView(role: RoleLike, userCount: number): RoleView {
  return {
    id: role._id.toString(),
    key: role.key,
    name: role.name,
    description: role.description,
    permissions: [...role.permissions].sort(),
    system: role.system,
    active: role.active,
    userCount
  };
}

function snapshot(role: RoleLike) {
  return { key: role.key, name: role.name, permissions: [...role.permissions].sort(), active: role.active };
}

export async function listRoles(): Promise<RoleView[]> {
  const [roles, counts] = await Promise.all([
    RoleModel.find().sort({ system: -1, name: 1 }).lean(),
    UserModel.aggregate<{ _id: Types.ObjectId; count: number }>([{ $group: { _id: "$roleId", count: { $sum: 1 } } }])
  ]);
  const countByRole = new Map(counts.map((item) => [item._id.toString(), item.count]));
  return roles.map((role) => toView(role, countByRole.get(role._id.toString()) ?? 0));
}

export async function createRole(
  input: { key: string; name: string; description?: string | undefined; permissions: Permission[] },
  actor: Actor
): Promise<RoleView> {
  const role = await inTransaction(async (session) => {
    if (await RoleModel.exists({ key: input.key }).session(session)) {
      throw conflict("ROLE_KEY_IN_USE", "Ya existe un rol con esa clave");
    }
    const [created] = await RoleModel.create([{
      key: input.key,
      name: input.name,
      description: input.description ?? "",
      permissions: input.permissions,
      system: false,
      active: true
    }], { session });
    if (!created) throw new Error("Role was not created");
    await writeAudit(actor, { action: "role.created", entity: "role", entityId: created._id, after: snapshot(created) }, session);
    return created;
  });
  return toView(role, 0);
}

/**
 * Reglas: el rol Administrador siempre conserva todos los permisos y no se desactiva; un rol de
 * sistema no se desactiva; un rol con usuarios activos no se desactiva. Cambiar permisos tiene
 * efecto en la siguiente petición (se leen en cada una), sin cerrar sesiones.
 */
export async function updateRole(
  id: string,
  input: { name?: string | undefined; description?: string | undefined; permissions?: Permission[] | undefined; active?: boolean | undefined },
  actor: Actor
): Promise<RoleView> {
  const result = await inTransaction(async (session) => {
    const role = await RoleModel.findById(id).session(session);
    if (!role) throw notFound("El rol no existe");
    const before = snapshot(role);

    if (role.key === SYSTEM_ROLE_KEYS.ADMIN && input.permissions !== undefined
      && input.permissions.length !== PERMISSION_VALUES.length) {
      throw conflict("ADMIN_ROLE_LOCKED", "El rol Administrador conserva siempre todos los permisos");
    }
    if (input.active === false && role.active) {
      if (role.system) throw conflict("SYSTEM_ROLE_LOCKED", "Los roles de sistema no se pueden desactivar");
      const activeUsers = await UserModel.countDocuments({ roleId: role._id, active: true }).session(session);
      if (activeUsers > 0) {
        throw conflict("ROLE_IN_USE", "El rol tiene usuarios activos; asígnales otro rol primero", { activeUsers });
      }
    }

    if (input.name !== undefined) role.name = input.name;
    if (input.description !== undefined) role.description = input.description;
    if (input.permissions !== undefined) role.permissions = input.permissions;
    if (input.active !== undefined) role.active = input.active;
    await role.save({ session });
    if (input.active === false) {
      const users = await UserModel.find({ roleId: role._id }).select("_id").session(session);
      await SessionModel.deleteMany({ userId: { $in: users.map((user) => user._id) } }, { session });
    }
    await writeAudit(actor, { action: "role.updated", entity: "role", entityId: role._id, before, after: snapshot(role) }, session);
    const userCount = await UserModel.countDocuments({ roleId: role._id }).session(session);
    return { role, userCount };
  });
  return toView(result.role, result.userCount);
}
