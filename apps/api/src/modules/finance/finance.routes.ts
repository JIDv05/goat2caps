import { Router, type Request, type Response } from "express";
import { DateRangeQuerySchema, ListMovementsQuerySchema, PERMISSIONS } from "@goat2caps/shared";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { financeSummary, listMovements } from "./finance.service.js";

/** /api/admin/finance — libro financiero y caja del periodo (solo lectura). */
export function createFinanceRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.FINANCE_READ);
  router.get("/movements", read, async (request: Request, response: Response) => {
    response.json({ data: await listMovements(parseInput(ListMovementsQuerySchema, request.query)) });
  });
  router.get("/summary", read, async (request: Request, response: Response) => {
    response.json({ data: await financeSummary(parseInput(DateRangeQuerySchema, request.query)) });
  });
  return router;
}
