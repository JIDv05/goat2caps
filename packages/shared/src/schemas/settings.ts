import { z } from "zod";
import { phoneProblem } from "../phone.js";

const OptionalText = (max: number) => z.string().trim().max(max).optional();

export const WhatsappNumberSchema = z.string().trim().superRefine((value, context) => {
  const problem = phoneProblem(value);
  if (problem) context.addIssue({ code: "custom", message: problem });
});

/**
 * Configuración editable por el administrador. Cada guardado crea una versión nueva.
 * `onDemandDepositBps` refleja la regla del dueño (50 % = 5000 puntos básicos).
 * `stockPaymentPolicy` queda en null hasta que se defina P-02.
 */
export const UpdateSettingsSchema = z.object({
  whatsappNumber: WhatsappNumberSchema.nullable().optional(),
  contact: z.object({
    instagram: OptionalText(100),
    address: OptionalText(300),
    hours: OptionalText(200),
    email: z.string().trim().email().max(254).optional()
  }).strict().optional(),
  defaultLeadTimeDays: z.number().int().min(1).max(120).optional()
}).strict().refine((value) => Object.keys(value).length > 0, { message: "No hay cambios" });

export interface SettingsView {
  version: number;
  whatsappNumber: string | null;
  contact: { instagram?: string | undefined; address?: string | undefined; hours?: string | undefined; email?: string | undefined };
  defaultLeadTimeDays: number;
  onDemandDepositBps: number;
  stockPaymentPolicy: null;
  updatedAt: string | null;
}

export interface PublicSettingsView {
  whatsappNumber: string | null;
  contact: SettingsView["contact"];
  defaultLeadTimeDays: number;
}
