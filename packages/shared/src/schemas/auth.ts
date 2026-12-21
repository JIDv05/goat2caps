import { z } from "zod";
import { EmailSchema, PasswordSchema } from "./common.js";

export const LoginSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1, "Escribe tu contraseña").max(128)
}).strict();

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: PasswordSchema
}).strict().refine((value) => value.currentPassword !== value.newPassword, {
  path: ["newPassword"],
  message: "La nueva contraseña debe ser distinta de la actual"
});

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: { id: string; key: string; name: string };
  permissions: string[];
  mustChangePassword: boolean;
}
