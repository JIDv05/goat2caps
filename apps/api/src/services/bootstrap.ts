import { CreateUserSchema, EmailSchema, PasswordSchema, PersonNameSchema, SYSTEM_ROLE_KEYS } from "@goat2caps/shared";
import { inTransaction } from "../database/transaction.js";
import { AppError } from "../errors/app-error.js";
import { RoleModel, SessionModel, UserModel } from "../models/index.js";
import { hashPassword } from "../security/password.js";
import { SYSTEM_ACTOR, writeAudit } from "./audit.js";

/**
 * Primer administrador. Solo funciona si no existe ningún usuario activo con rol Administrador,
 * así que no puede usarse para crear cuentas extra. La contraseña la elige quien ejecuta el
 * comando (no es temporal).
 */
export async function createInitialAdmin(input: { name: string; email: string; password: string }) {
  const name = PersonNameSchema.parse(input.name);
  const email = EmailSchema.parse(input.email);
  const password = PasswordSchema.parse(input.password);
  const passwordHash = await hashPassword(password);
  return inTransaction(async (session) => {
    const adminRole = await RoleModel.findOne({ key: SYSTEM_ROLE_KEYS.ADMIN }).session(session);
    if (!adminRole) throw new AppError(500, "NOT_MIGRATED", "Ejecuta npm run db:migrate primero");
    if (await UserModel.exists({ roleId: adminRole._id, active: true }).session(session)) {
      throw new AppError(409, "ADMIN_EXISTS", "Ya existe un administrador activo; usa reset-admin si perdiste el acceso");
    }
    if (await UserModel.exists({ email }).session(session)) {
      throw new AppError(409, "EMAIL_IN_USE", "Ya existe un usuario con ese correo");
    }
    const [user] = await UserModel.create([{
      name, email, passwordHash, roleId: adminRole._id, active: true, mustChangePassword: false, createdBy: null
    }], { session });
    if (!user) throw new Error("Admin was not created");
    await writeAudit(SYSTEM_ACTOR, {
      action: "user.initial_admin_created", entity: "user", entityId: user._id,
      after: { name, email, role: SYSTEM_ROLE_KEYS.ADMIN }
    }, session);
    return { id: user._id.toString(), email };
  });
}

/** Restablece la contraseña de un administrador con una temporal y cierra sus sesiones. */
export async function resetAdminPassword(input: { email: string; temporaryPassword: string }): Promise<void> {
  const parsed = CreateUserSchema.pick({ email: true, temporaryPassword: true }).parse(input);
  const passwordHash = await hashPassword(parsed.temporaryPassword);
  await inTransaction(async (session) => {
    const adminRole = await RoleModel.findOne({ key: SYSTEM_ROLE_KEYS.ADMIN }).session(session);
    const user = await UserModel.findOne({ email: parsed.email }).session(session);
    if (!adminRole || !user || !user.roleId.equals(adminRole._id)) {
      throw new AppError(404, "ADMIN_NOT_FOUND", "No hay un administrador con ese correo");
    }
    await UserModel.updateOne(
      { _id: user._id },
      { $set: { passwordHash, mustChangePassword: true, active: true } },
      { session }
    );
    await SessionModel.deleteMany({ userId: user._id }, { session });
    await writeAudit(SYSTEM_ACTOR, { action: "user.admin_password_reset", entity: "user", entityId: user._id }, session);
  });
}
