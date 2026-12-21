import { z } from "zod";
import { EmailSchema, ObjectIdSchema, PageQuerySchema, PasswordSchema, PersonNameSchema } from "./common.js";

export const CreateUserSchema = z.object({
  name: PersonNameSchema,
  email: EmailSchema,
  roleId: ObjectIdSchema,
  /** Contraseña temporal: el usuario debe cambiarla al entrar. */
  temporaryPassword: PasswordSchema
}).strict();

export const UpdateUserSchema = z.object({
  name: PersonNameSchema.optional(),
  roleId: ObjectIdSchema.optional(),
  active: z.boolean().optional()
}).strict().refine((value) => Object.keys(value).length > 0, { message: "No hay cambios" });

export const ResetUserPasswordSchema = z.object({ temporaryPassword: PasswordSchema }).strict();

export const ListUsersQuerySchema = PageQuerySchema.extend({
  q: z.string().trim().max(80).optional(),
  active: z.enum(["true", "false"]).optional()
});

export interface UserView {
  id: string;
  name: string;
  email: string;
  role: { id: string; key: string; name: string };
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}
