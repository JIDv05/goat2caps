import { Router, type Request, type Response } from "express";
import { CreateCustomerSchema, ListCustomersQuerySchema, PERMISSIONS, UpdateCustomerSchema } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { objectIdParam } from "../params.js";
import { createCustomer, getCustomer, listCustomers, updateCustomer } from "./customers.service.js";

export function createCustomersRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.CUSTOMERS_READ);
  const write = requirePermission(PERMISSIONS.CUSTOMERS_WRITE);
  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listCustomers(parseInput(ListCustomersQuerySchema, request.query)) });
  });
  router.post("/", write, async (request: Request, response: Response) => {
    const input = parseInput(CreateCustomerSchema, request.body, "INVALID_CUSTOMER");
    response.status(201).json({ data: await createCustomer(input, actorOf(request)) });
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getCustomer(objectIdParam(request, "id", "El cliente no existe")) });
  });
  router.patch("/:id", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El cliente no existe");
    const input = parseInput(UpdateCustomerSchema, request.body, "INVALID_CUSTOMER");
    response.json({ data: await updateCustomer(id, input, actorOf(request)) });
  });
  return router;
}
