import { z } from "zod";
import { PERMISSION_VALUES } from "../permissions.js";

const PermissionListSchema = z.array(z.enum(PERMISSION_VALUES)).max(PERMISSION_VALUES.length)
  .transform((list) => Array.from(new Set(list)).sort());

export const RoleKeySchema = z.string().trim().toLowerCase()
  .regex(/^[a-z][a-z0-9-]{1,39}$/, "La clave usa letras minúsculas, números y guiones (2 a 40)");

export const CreateRoleSchema = z.object({
  key: RoleKeySchema,
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional(),
  permissions: PermissionListSchema
}).strict();

export const UpdateRoleSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(300).optional(),
  permissions: PermissionListSchema.optional(),
  active: z.boolean().optional()
}).strict().refine((value) => Object.keys(value).length > 0, { message: "No hay cambios" });

export interface RoleView {
  id: string;
  key: string;
  name: string;
  description: string;
  permissions: string[];
  system: boolean;
  active: boolean;
  userCount: number;
}
