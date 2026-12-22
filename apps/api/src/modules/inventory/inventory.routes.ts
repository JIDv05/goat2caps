import { Router, type Request, type Response } from "express";
import {
  InventoryAdjustmentSchema, InventoryEntrySchema, ListInventoryQuerySchema, PageQuerySchema, PERMISSIONS
} from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { idempotencyKeyOf } from "../idempotency.js";
import { objectIdParam } from "../params.js";
import { listInventory, listMovements, registerAdjustment, registerEntry } from "./inventory.service.js";

/** /api/admin/inventory — existencias por producto; cambian solo con movimientos. */
export function createInventoryRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.INVENTORY_READ);
  const adjust = requirePermission(PERMISSIONS.INVENTORY_ADJUST);
  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listInventory(parseInput(ListInventoryQuerySchema, request.query)) });
  });
  router.get("/:productId/movements", read, async (request: Request, response: Response) => {
    const productId = objectIdParam(request, "productId", "El producto no existe");
    response.json({ data: await listMovements(productId, parseInput(PageQuerySchema, request.query)) });
  });
  router.post("/:productId/entries", adjust, async (request: Request, response: Response) => {
    const productId = objectIdParam(request, "productId", "El producto no existe");
    const key = idempotencyKeyOf(request);
    const input = parseInput(InventoryEntrySchema, request.body, "INVALID_ENTRY");
    response.status(201).json({ data: await registerEntry(productId, input, key, actorOf(request)) });
  });
  router.post("/:productId/adjustments", adjust, async (request: Request, response: Response) => {
    const productId = objectIdParam(request, "productId", "El producto no existe");
    const key = idempotencyKeyOf(request);
    const input = parseInput(InventoryAdjustmentSchema, request.body, "INVALID_ADJUSTMENT");
    response.status(201).json({ data: await registerAdjustment(productId, input, key, actorOf(request)) });
  });
  return router;
}
