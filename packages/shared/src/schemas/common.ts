import { z } from "zod";

export const ObjectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Identificador inválido");

export const PageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export const EmailSchema = z.string().trim().toLowerCase().email("Escribe un correo válido").max(254);

/** Política de contraseña (Betech): 12 a 128 caracteres. */
export const PasswordSchema = z.string()
  .min(12, "La contraseña debe tener al menos 12 caracteres")
  .max(128, "La contraseña no puede superar 128 caracteres");

export const PersonNameSchema = z.string().trim().min(2, "Escribe un nombre").max(80);

/** Motivo obligatorio para acciones sensibles. */
export const ReasonSchema = z.string().trim().min(5, "Escribe un motivo (mínimo 5 caracteres)").max(300);

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}
