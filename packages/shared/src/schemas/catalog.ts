import { z } from "zod";
import { parseLempirasInput } from "../money.js";
import { ObjectIdSchema, PageQuerySchema } from "./common.js";

const Name = z.string().trim().min(2, "Escribe un nombre (mínimo 2 caracteres)").max(60);
const OptionalText = (max: number) => z.string().trim().max(max).optional();

/** Monto escrito por una persona ("1,200.00", "L 1200") → centavos. Debe ser mayor que cero. */
export const MoneyInputSchema = z.string().trim().max(40).transform((value, context) => {
  const parsed = parseLempirasInput(value);
  if (!parsed.ok || parsed.cents <= 0n) {
    context.addIssue({ code: "custom", message: "Escribe un monto válido mayor que cero, por ejemplo 1,200.00" });
    return z.NEVER;
  }
  return parsed.cents;
});

/** Igual que MoneyInputSchema pero admite 0 (p. ej. costo de referencia desconocido = vacío). */
export const OptionalMoneyInputSchema = z.string().trim().max(40).transform((value, context) => {
  if (value === "") return null;
  const parsed = parseLempirasInput(value);
  if (!parsed.ok) {
    context.addIssue({ code: "custom", message: "Escribe un monto válido, por ejemplo 650.00" });
    return z.NEVER;
  }
  return parsed.cents;
});

// --- Marcas y categorías (entidades administrables, RN-12) ---

export const CreateBrandSchema = z.object({
  name: Name,
  description: OptionalText(500),
  imageFileId: ObjectIdSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional()
}).strict();

export const UpdateBrandSchema = CreateBrandSchema.partial().extend({ active: z.boolean().optional() }).strict()
  .refine((value) => Object.keys(value).length > 0, { message: "No hay cambios" });

export const CreateCategorySchema = z.object({
  name: Name,
  description: OptionalText(500),
  imageFileId: ObjectIdSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional()
}).strict();

export const UpdateCategorySchema = CreateCategorySchema.partial().extend({ active: z.boolean().optional() }).strict()
  .refine((value) => Object.keys(value).length > 0, { message: "No hay cambios" });

export interface TaxonomyView {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageFileId: string | null;
  sortOrder: number;
  active: boolean;
  productCount: number;
}

// --- Productos (modelo comercial publicado; no son unidades físicas) ---

const PhotoSchema = z.object({ fileId: ObjectIdSchema, alt: z.string().trim().max(150).optional() }).strict();

export const ProductAttributesSchema = z.object({
  color: OptionalText(60),
  material: OptionalText(60),
  closure: OptionalText(60),
  fit: OptionalText(60)
}).strict();

export const OnDemandInputSchema = z.object({
  enabled: z.boolean(),
  /** null = usar el tiempo por defecto de Configuración (7 días, RN-06). */
  leadTimeDays: z.number().int().min(1).max(120).nullable().optional(),
  referenceCost: OptionalMoneyInputSchema.optional()
}).strict();

export const CreateProductSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del producto").max(120),
  description: z.string().trim().max(4000).optional(),
  brandId: ObjectIdSchema,
  categoryIds: z.array(ObjectIdSchema).min(1, "Elige al menos una categoría").max(5),
  price: MoneyInputSchema,
  photos: z.array(PhotoSchema).max(10).optional(),
  attributes: ProductAttributesSchema.optional(),
  onDemand: OnDemandInputSchema.optional(),
  published: z.boolean().optional(),
  featured: z.boolean().optional()
}).strict();

export const UpdateProductSchema = CreateProductSchema.partial().extend({ active: z.boolean().optional() }).strict()
  .refine((value) => Object.keys(value).length > 0, { message: "No hay cambios" });

export const PRODUCT_AVAILABILITY = ["IN_STOCK", "ON_DEMAND", "UNAVAILABLE"] as const;
export type ProductAvailability = (typeof PRODUCT_AVAILABILITY)[number];

export const ListProductsQuerySchema = PageQuerySchema.extend({
  q: z.string().trim().max(80).optional(),
  brandId: ObjectIdSchema.optional(),
  categoryId: ObjectIdSchema.optional(),
  published: z.enum(["true", "false"]).optional(),
  active: z.enum(["true", "false"]).optional(),
  availability: z.enum(PRODUCT_AVAILABILITY).optional()
});

/**
 * Disponibilidad derivada (docs/03 §3.5): con unidades libres está en stock; si no, puede
 * encargarse cuando el producto acepta pedidos. Publicar no implica tener unidades.
 */
export function productAvailability(input: { available: number; onDemandEnabled: boolean }): ProductAvailability {
  if (input.available > 0) return "IN_STOCK";
  if (input.onDemandEnabled) return "ON_DEMAND";
  return "UNAVAILABLE";
}

export interface ProductView {
  id: string;
  code: string;
  slug: string;
  name: string;
  description: string;
  brand: { id: string; name: string };
  categories: Array<{ id: string; name: string }>;
  /** Centavos como texto (los importes nunca viajan como número flotante). */
  priceCents: string;
  photos: Array<{ fileId: string; url: string; alt: string }>;
  attributes: { color?: string; material?: string; closure?: string; fit?: string };
  onDemand: { enabled: boolean; leadTimeDays: number | null; effectiveLeadTimeDays: number; referenceCostCents: string | null };
  stock: { available: number; reserved: number; onHand: number };
  availability: ProductAvailability;
  published: boolean;
  featured: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
