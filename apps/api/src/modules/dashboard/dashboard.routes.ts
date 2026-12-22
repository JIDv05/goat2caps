import { Router, type Request, type Response } from "express";
import { DateRangeQuerySchema, PERMISSIONS } from "@goat2caps/shared";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { dashboard, salesReport } from "./dashboard.service.js";

/** /api/admin/dashboard — indicadores del día y del mes. */
export function createDashboardRouter(): Router {
  const router = Router();
  router.get("/", requirePermission(PERMISSIONS.DASHBOARD_VIEW), async (_request: Request, response: Response) => {
    response.json({ data: await dashboard() });
  });
  return router;
}

/** /api/admin/reports — reportes por periodo. */
export function createReportsRouter(): Router {
  const router = Router();
  router.get("/sales", requirePermission(PERMISSIONS.REPORTS_VIEW), async (request: Request, response: Response) => {
    response.json({ data: await salesReport(parseInput(DateRangeQuerySchema, request.query)) });
  });
  return router;
}
