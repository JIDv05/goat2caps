import { Router, type Request, type Response } from "express";
import { CreateSupplierSchema, ListSuppliersQuerySchema, PERMISSIONS, UpdateSupplierSchema } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { objectIdParam } from "../params.js";
import { createSupplier, getSupplier, listSuppliers, updateSupplier } from "./suppliers.service.js";

export function createSuppliersRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.SUPPLIERS_READ);
  const write = requirePermission(PERMISSIONS.SUPPLIERS_WRITE);
  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listSuppliers(parseInput(ListSuppliersQuerySchema, request.query)) });
  });
  router.post("/", write, async (request: Request, response: Response) => {
    const input = parseInput(CreateSupplierSchema, request.body, "INVALID_SUPPLIER");
    response.status(201).json({ data: await createSupplier(input, actorOf(request)) });
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getSupplier(objectIdParam(request, "id", "El proveedor no existe")) });
  });
  router.patch("/:id", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El proveedor no existe");
    const input = parseInput(UpdateSupplierSchema, request.body, "INVALID_SUPPLIER");
    response.json({ data: await updateSupplier(id, input, actorOf(request)) });
  });
  return router;
}
