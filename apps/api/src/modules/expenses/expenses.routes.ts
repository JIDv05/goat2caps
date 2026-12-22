import express, { Router, type Request, type Response } from "express";
import { CreateExpenseSchema, FILE_RULES, ListExpensesQuerySchema, PERMISSIONS, VoidSchema } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { openFile, uploadFile } from "../files/files.service.js";
import { idempotencyKeyOf } from "../idempotency.js";
import { objectIdParam } from "../params.js";
import { createExpense, expenseCategories, getExpense, listExpenses, voidExpense } from "./expenses.service.js";

/** /api/admin/expenses — gastos operativos del negocio. */
export function createExpensesRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.EXPENSES_READ);
  const write = requirePermission(PERMISSIONS.EXPENSES_WRITE);
  const notFoundMessage = "El gasto no existe";

  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listExpenses(parseInput(ListExpensesQuerySchema, request.query)) });
  });
  router.get("/categories", read, async (_request: Request, response: Response) => {
    response.json({ data: await expenseCategories() });
  });
  router.post("/", write, async (request: Request, response: Response) => {
    const key = idempotencyKeyOf(request);
    const input = parseInput(CreateExpenseSchema, request.body, "INVALID_EXPENSE");
    response.status(201).json({ data: await createExpense(input, key, actorOf(request)) });
  });
  router.post(
    "/proofs",
    write,
    express.raw({ type: () => true, limit: FILE_RULES.EXPENSE_PROOF.maxBytes + 1 }),
    async (request: Request, response: Response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const stored = await uploadFile("EXPENSE_PROOF", body, actorOf(request));
      response.status(201).json({ data: { ...stored, url: `/api/admin/expenses/proofs/${stored.id}` } });
    }
  );
  router.get("/proofs/:fileId", read, async (request: Request, response: Response) => {
    const opened = await openFile(objectIdParam(request, "fileId", "El comprobante no existe"), { publicOnly: false, kinds: ["EXPENSE_PROOF"] });
    response.setHeader("Content-Type", opened.file.contentType);
    response.setHeader("Cache-Control", "private, no-store");
    opened.stream.on("error", () => response.destroy());
    opened.stream.pipe(response);
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getExpense(objectIdParam(request, "id", notFoundMessage)) });
  });
  router.post("/:id/void", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    const input = parseInput(VoidSchema, request.body, "INVALID_VOID");
    response.json({ data: await voidExpense(id, input.reason, actorOf(request)) });
  });
  return router;
}
