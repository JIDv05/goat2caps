import { Router, type Request, type Response } from "express";
import { CancelDeliverySchema, DispatchDeliverySchema, FailDeliverySchema, ListDeliveriesQuerySchema, PERMISSIONS } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { objectIdParam } from "../params.js";
import { cancelDelivery, completeDelivery, dispatchDelivery, failDelivery, getDelivery, listDeliveries } from "./deliveries.service.js";

/** /api/admin/deliveries — seguimiento de entregas; se crean desde el pedido. */
export function createDeliveriesRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.DELIVERIES_READ);
  const write = requirePermission(PERMISSIONS.DELIVERIES_WRITE);
  const message = "La entrega no existe";
  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listDeliveries(parseInput(ListDeliveriesQuerySchema, request.query)) });
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getDelivery(objectIdParam(request, "id", message)) });
  });
  router.post("/:id/dispatch", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", message);
    response.json({ data: await dispatchDelivery(id, parseInput(DispatchDeliverySchema, request.body), actorOf(request)) });
  });
  router.post("/:id/complete", write, async (request: Request, response: Response) => {
    response.json({ data: await completeDelivery(objectIdParam(request, "id", message), actorOf(request)) });
  });
  router.post("/:id/fail", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", message);
    response.json({ data: await failDelivery(id, parseInput(FailDeliverySchema, request.body).reason, actorOf(request)) });
  });
  router.post("/:id/cancel", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", message);
    response.json({ data: await cancelDelivery(id, parseInput(CancelDeliverySchema, request.body).reason, actorOf(request)) });
  });
  return router;
}
