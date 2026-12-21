import { Types, type ClientSession } from "mongoose";
import { SYSTEM_ROLE_KEYS, type Page, type UserView } from "@goat2caps/shared";
import { inTransaction } from "../../database/transaction.js";
import { AppError, conflict, notFound } from "../../errors/app-error.js";
import { RoleModel, SessionModel, UserModel, type RoleRecord, type UserRecord } from "../../models/index.js";
import { hashPassword } from "../../security/password.js";
import { writeAudit, type Actor } from "../../services/audit.js";

type UserLike = Pick<UserRecord, "name" | "email" | "roleId" | "active" | "mustChangePassword" | "lastLoginAt" | "createdAt"> & { _id: Types.ObjectId };

function toView(user: UserLike, role: Pick<RoleRecord, "key" | "name"> & { _id: Types.ObjectId } | undefined): UserView {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: role ? { id: role._id.toString(), key: role.key, name: role.name } : { id: user.roleId.toString(), key: "", name: "" },
    active: user.active,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString()
  };
}

function snapshot(user: UserLike) {
  return { name: user.name, email: user.email, roleId: user.roleId, active: user.active };
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function listUsers(query: { page: number; limit: number; q?: string | undefined; active?: "true" | "false" | undefined }): Promise<Page<UserView>> {
  const filter: Record<string, unknown> = {};
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  if (query.active) filter.active = query.active === "true";
  const [users, total] = await Promise.all([
    UserModel.find(filter).sort({ name: 1, _id: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    UserModel.countDocuments(filter)
  ]);
  const roles = await RoleModel.find({ _id: { $in: users.map((user) => user.roleId) } }).lean();
  const roleById = new Map(roles.map((role) => [role._id.toString(), role]));
  return {
    items: users.map((user) => toView(user, roleById.get(user.roleId.toString()))),
    page: query.page,
    limit: query.limit,
    total
  };
}

export async function getUser(id: string): Promise<UserView> {
  const user = await UserModel.findById(id).lean();
  if (!user) throw notFound("El usuario no existe");
  const role = await RoleModel.findById(user.roleId).lean();
  return toView(user, role ?? undefined);
}

async function requireAssignableRole(roleId: string, session?: ClientSession) {
  const role = await RoleModel.findById(roleId).session(session ?? null);
  if (!role) throw new AppError(400, "ROLE_NOT_FOUND", "El rol no existe");
  if (!role.active) throw new AppError(400, "ROLE_INACTIVE", "El rol está inactivo");
  return role;
}

export async function createUser(
  input: { name: string; email: string; roleId: string; temporaryPassword: string },
  actor: Actor
): Promise<UserView> {
  const passwordHash = await hashPassword(input.temporaryPassword);
  const created = await inTransaction(async (session) => {
    const role = await requireAssignableRole(input.roleId, session);
    if (await UserModel.exists({ email: input.email }).session(session)) {
      throw conflict("EMAIL_IN_USE", "Ya existe un usuario con ese correo");
    }
    const [user] = await UserModel.create([{
      name: input.name,
      email: input.email,
      passwordHash,
      roleId: role._id,
      active: true,
      mustChangePassword: true,
      createdBy: actor.userId
    }], { session });
    if (!user) throw new Error("User was not created");
    await writeAudit(actor, { action: "user.created", entity: "user", entityId: user._id, after: snapshot(user) }, session);
    return { user, role };
  });
  return toView(created.user, created.role);
}

/**
 * Debe quedar al menos un usuario activo con el rol Administrador; se comprueba dentro de la
 * transacción que hace el cambio.
 */
async function assertAnotherActiveAdmin(userId: Types.ObjectId, session: ClientSession): Promise<void> {
  const adminRole = await RoleModel.findOne({ key: SYSTEM_ROLE_KEYS.ADMIN }).session(session);
  if (!adminRole) throw new Error("Admin role is missing");
  const others = await UserModel.countDocuments({ _id: { $ne: userId }, roleId: adminRole._id, active: true }).session(session);
  if (others === 0) {
    throw conflict("LAST_ADMIN", "Debe quedar al menos un administrador activo");
  }
}

export async function updateUser(
  id: string,
  input: { name?: string | undefined; roleId?: string | undefined; active?: boolean | undefined },
  actor: Actor
): Promise<UserView> {
  const result = await inTransaction(async (session) => {
    const user = await UserModel.findById(id).session(session);
    if (!user) throw notFound("El usuario no existe");
    const before = snapshot(user);
    const currentRole = await RoleModel.findById(user.roleId).session(session);

    const changesRole = input.roleId !== undefined && input.roleId !== user.roleId.toString();
    const deactivates = input.active === false && user.active;
    if (actor.userId?.equals(user._id) && (changesRole || deactivates)) {
      throw conflict("SELF_LOCKOUT", "No puedes cambiar tu propio rol ni desactivar tu cuenta");
    }
    if (currentRole?.key === SYSTEM_ROLE_KEYS.ADMIN && user.active && (changesRole || deactivates)) {
      await assertAnotherActiveAdmin(user._id, session);
    }

    let role = currentRole;
    if (changesRole && input.roleId) {
      role = await requireAssignableRole(input.roleId, session);
      user.roleId = role._id;
    }
    if (input.name !== undefined) user.name = input.name;
    if (input.active !== undefined) user.active = input.active;
    await user.save({ session });

    // Quitar acceso o cambiar de rol cierra las sesiones abiertas de esa cuenta.
    if (changesRole || deactivates) await SessionModel.deleteMany({ userId: user._id }, { session });
    await writeAudit(actor, {
      action: deactivates ? "user.deactivated" : "user.updated",
      entity: "user",
      entityId: user._id,
      before,
      after: snapshot(user)
    }, session);
    return { user, role };
  });
  return toView(result.user, result.role ?? undefined);
}

/** Restablece con contraseña temporal: obliga a cambiarla y cierra todas sus sesiones. */
export async function resetUserPassword(id: string, temporaryPassword: string, actor: Actor): Promise<void> {
  const passwordHash = await hashPassword(temporaryPassword);
  await inTransaction(async (session) => {
    const changed = await UserModel.updateOne(
      { _id: id },
      { $set: { passwordHash, mustChangePassword: true } },
      { session }
    );
    if (changed.matchedCount !== 1) throw notFound("El usuario no existe");
    await SessionModel.deleteMany({ userId: new Types.ObjectId(id) }, { session });
    await writeAudit(actor, { action: "user.password_reset", entity: "user", entityId: new Types.ObjectId(id) }, session);
  });
}
