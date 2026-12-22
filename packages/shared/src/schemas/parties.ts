import { z } from "zod";
import { HONDURAS_DEPARTMENTS } from "../honduras.js";
import { phoneProblem } from "../phone.js";
import { PageQuerySchema } from "./common.js";

const Text = (max: number) => z.string().trim().max(max);

const PhoneSchema = z.string().trim().superRefine((value, context) => {
  const problem = phoneProblem(value);
  if (problem) context.addIssue({ code: "custom", message: problem });
});
/** Teléfono opcional: vacío = sin dato. */
const OptionalPhoneSchema = z.string().trim().superRefine((value, context) => {
  if (!value) return;
  const problem = phoneProblem(value);
  if (problem) context.addIssue({ code: "custom", message: problem });
});

// --- Proveedores ---

export const CreateSupplierSchema = z.object({
  tradeName: z.string().trim().min(2, "Escribe el nombre comercial").max(100),
  contactName: Text(80).optional(),
  phone: OptionalPhoneSchema.optional(),
  whatsapp: OptionalPhoneSchema.optional(),
  address: Text(300).optional(),
  notes: Text(1000).optional(),
  /** Tiempo habitual de entrega de este proveedor (informativo; el estimado de cada adquisición se fija al pedir). */
  defaultLeadTimeDays: z.number().int().min(1).max(120).nullable().optional()
}).strict();

export const UpdateSupplierSchema = CreateSupplierSchema.partial().extend({ active: z.boolean().optional() }).strict()
  .refine((value) => Object.keys(value).length > 0, { message: "No hay cambios" });

export const ListSuppliersQuerySchema = PageQuerySchema.extend({
  q: Text(80).optional(),
  active: z.enum(["true", "false"]).optional()
});

export interface SupplierView {
  id: string;
  code: string;
  tradeName: string;
  contactName: string;
  phone: string | null;
  whatsapp: string | null;
  address: string;
  notes: string;
  defaultLeadTimeDays: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- Clientes (registrados por el administrador; no tienen cuenta pública) ---

export const CreateCustomerSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del cliente").max(100),
  phone: PhoneSchema,
  whatsapp: OptionalPhoneSchema.optional(),
  department: z.enum(HONDURAS_DEPARTMENTS).nullable().optional(),
  municipality: Text(80).optional(),
  address: Text(300).optional(),
  notes: Text(1000).optional(),
  /** El teléfono ya pertenece a otro cliente y el administrador confirma que es otra persona (P-13). */
  confirmDuplicatePhone: z.boolean().optional()
}).strict();

export const UpdateCustomerSchema = CreateCustomerSchema.partial().extend({ active: z.boolean().optional() }).strict()
  .refine((value) => Object.keys(value).some((key) => key !== "confirmDuplicatePhone"), { message: "No hay cambios" });

export const ListCustomersQuerySchema = PageQuerySchema.extend({
  q: Text(80).optional(),
  department: z.enum(HONDURAS_DEPARTMENTS).optional(),
  active: z.enum(["true", "false"]).optional()
});

export interface CustomerView {
  id: string;
  code: string;
  name: string;
  phone: string;
  whatsapp: string | null;
  department: string | null;
  municipality: string;
  address: string;
  notes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
