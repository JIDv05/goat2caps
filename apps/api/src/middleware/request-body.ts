// Reutilizado de Betech (apps/api/src/middleware/request-body.ts).
import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../errors/app-error.js";

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

const MAX_ARRAY_ITEMS = 100;
const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema).max(MAX_ARRAY_ITEMS),
    z.record(z.string(), jsonValueSchema)
  ])
);

export const validateRequestBody: RequestHandler = (request, _response, next) => {
  if (request.body === undefined) {
    next();
    return;
  }

  const result = jsonValueSchema.safeParse(request.body);
  if (!result.success) {
    next(new AppError(400, "INVALID_REQUEST_BODY", "El cuerpo de la solicitud supera los límites permitidos"));
    return;
  }
  next();
};
