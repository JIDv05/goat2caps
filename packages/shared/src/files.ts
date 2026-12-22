/** Archivos que acepta el sistema (se validan por su firma, no por la extensión). */
export const FILE_KINDS = ["PRODUCT_PHOTO", "BRAND_LOGO", "PAYMENT_PROOF", "PURCHASE_PROOF", "EXPENSE_PROOF"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PROOF_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export type StoredFileType = (typeof PROOF_TYPES)[number];

/** Tipos y tamaño máximo por clase de archivo. Las fotos de producto pueden ser grandes (tienda visual). */
export const FILE_RULES: Record<FileKind, { types: readonly StoredFileType[]; maxBytes: number; public: boolean }> = {
  PRODUCT_PHOTO: { types: IMAGE_TYPES, maxBytes: 3 * 1024 * 1024, public: true },
  BRAND_LOGO: { types: IMAGE_TYPES, maxBytes: 1024 * 1024, public: true },
  PAYMENT_PROOF: { types: PROOF_TYPES, maxBytes: 5 * 1024 * 1024, public: false },
  PURCHASE_PROOF: { types: PROOF_TYPES, maxBytes: 5 * 1024 * 1024, public: false },
  EXPENSE_PROOF: { types: PROOF_TYPES, maxBytes: 5 * 1024 * 1024, public: false }
};

/** Detecta el tipo real por los primeros bytes. */
export function sniffFileType(bytes: Uint8Array): StoredFileType | null {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  return null;
}

export interface FileView {
  id: string;
  kind: FileKind;
  contentType: StoredFileType;
  sizeBytes: number;
  url: string;
}
