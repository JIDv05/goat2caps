import { Router, type Request, type Response } from "express";
import {
  CancelOrderSchema, CreateDeliverySchema, CreateOrderSchema, ListOrdersQuerySchema, PERMISSIONS, RegisterPaymentSchema,
  ResolveCancellationSchema, UpdateOrderShippingSchema
} from "@goat2caps/shared";
import { createDelivery } from "../deliveries/deliveries.service.js";
import { cancelOrder, resolveCancellation } from "./cancellation.service.js";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { idempotencyKeyOf } from "../idempotency.js";
import { objectIdParam } from "../params.js";
import { registerPayment } from "../payments/payments.service.js";
import { createOrder, getOrder, listOrders, updateShipping } from "./orders.service.js";

export function createOrdersRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.ORDERS_READ);
  const write = requirePermission(PERMISSIONS.ORDERS_WRITE);
  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listOrders(parseInput(ListOrdersQuerySchema, request.query)) });
  });
  router.post("/", write, async (request: Request, response: Response) => {
    const key = idempotencyKeyOf(request);
    const input = parseInput(CreateOrderSchema, request.body, "INVALID_ORDER");
    response.status(201).json({ data: await createOrder(input, key, actorOf(request)) });
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getOrder(objectIdParam(request, "id", "El pedido no existe")) });
  });
  router.patch("/:id/shipping", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El pedido no existe");
    const input = parseInput(UpdateOrderShippingSchema, request.body, "INVALID_SHIPPING");
    response.json({ data: await updateShipping(id, input.shipping, actorOf(request)) });
  });
  router.post("/:id/payments", requirePermission(PERMISSIONS.PAYMENTS_REGISTER), async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El pedido no existe");
    const key = idempotencyKeyOf(request);
    const input = parseInput(RegisterPaymentSchema, request.body, "INVALID_PAYMENT");
    response.status(201).json({ data: await registerPayment(id, input, key, actorOf(request)) });
  });
  router.post("/:id/deliveries", requirePermission(PERMISSIONS.DELIVERIES_WRITE), async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El pedido no existe");
    const input = parseInput(CreateDeliverySchema, request.body, "INVALID_DELIVERY");
    response.status(201).json({ data: await createDelivery(id, input, actorOf(request)) });
  });
  router.post("/:id/cancel", requirePermission(PERMISSIONS.ORDERS_CANCEL), async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El pedido no existe");
    response.json({ data: await cancelOrder(id, parseInput(CancelOrderSchema, request.body, "INVALID_CANCELLATION").reason, actorOf(request)) });
  });
  router.post("/:id/cancellation/resolve", requirePermission(PERMISSIONS.PAYMENTS_REFUND), async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El pedido no existe");
    const input = parseInput(ResolveCancellationSchema, request.body, "INVALID_RESOLUTION");
    response.json({ data: await resolveCancellation(id, input, actorOf(request)) });
  });
  return router;
}
