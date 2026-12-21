import { Router, type Request, type Response } from "express";
import { ListAuditQuerySchema, PERMISSIONS } from "@goat2caps/shared";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { listAudit } from "./audit.service.js";

export function createAuditRouter(): Router {
  const router = Router();
  router.use(requirePermission(PERMISSIONS.AUDIT_READ));
  router.get("/", async (request: Request, response: Response) => {
    response.json({ data: await listAudit(parseInput(ListAuditQuerySchema, request.query)) });
  });
  return router;
}
