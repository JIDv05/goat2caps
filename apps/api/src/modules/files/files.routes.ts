import express, { Router, type Request, type Response } from "express";
import { FILE_KINDS, FILE_RULES, PERMISSIONS, type FileKind } from "@goat2caps/shared";
import { AppError } from "../../errors/app-error.js";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { objectIdParam } from "../params.js";
import { openFile, uploadFile } from "./files.service.js";

/** Clases de archivo que este módulo acepta por ahora: imágenes del catálogo. */
const CATALOG_KINDS: readonly FileKind[] = ["PRODUCT_PHOTO", "BRAND_LOGO"];
const MAX_UPLOAD = Math.max(...Object.values(FILE_RULES).map((rule) => rule.maxBytes));

function sendFile(response: Response, opened: Awaited<ReturnType<typeof openFile>>, cache: string) {
  response.setHeader("Content-Type", opened.file.contentType);
  response.setHeader("Content-Length", String(opened.file.sizeBytes));
  response.setHeader("Cache-Control", cache);
  response.setHeader("Content-Disposition", "inline");
  opened.stream.on("error", () => response.destroy());
  opened.stream.pipe(response);
}

/** /api/admin/files — subida binaria (`?kind=PRODUCT_PHOTO`) y descarga con permiso. */
export function createFilesRouter(): Router {
  const router = Router();
  router.post(
    "/",
    requirePermission(PERMISSIONS.CATALOG_WRITE),
    express.raw({ type: () => true, limit: MAX_UPLOAD + 1 }),
    async (request: Request, response: Response) => {
      const kind = String(request.query.kind ?? "") as FileKind;
      if (!FILE_KINDS.includes(kind) || !CATALOG_KINDS.includes(kind)) {
        throw new AppError(400, "INVALID_FILE_KIND", "Clase de archivo no permitida");
      }
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      response.status(201).json({ data: await uploadFile(kind, body, actorOf(request)) });
    }
  );
  router.get("/:id", requirePermission(PERMISSIONS.CATALOG_READ), async (request: Request, response: Response) => {
    const opened = await openFile(objectIdParam(request, "id", "El archivo no existe"), { publicOnly: false, kinds: CATALOG_KINDS });
    sendFile(response, opened, "private, no-store");
  });
  return router;
}

/** /api/public/files/:id — solo archivos públicos (fotos de producto, logos). Inmutables: caché larga. */
export async function publicFileHandler(request: Request, response: Response) {
  const opened = await openFile(objectIdParam(request, "id", "El archivo no existe"), { publicOnly: true });
  sendFile(response, opened, "public, max-age=31536000, immutable");
}
