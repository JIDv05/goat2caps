import express, { Router, type Request, type Response } from "express";
import {
  AttachPurchaseProofSchema, CancelPurchaseSchema, CreatePurchaseSchema, FILE_RULES, ListPurchasesQuerySchema, PERMISSIONS,
  ReceivePurchaseSchema, RegisterSupplierPaymentSchema, UpdatePurchaseEtaSchema, VoidSchema
} from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { openFile, uploadFile } from "../files/files.service.js";
import { idempotencyKeyOf } from "../idempotency.js";
import { objectIdParam } from "../params.js";
import {
  attachProofs, cancelPurchase, createPurchase, getPurchase, listPurchases, pendingProcurement, receivePurchase, updateEta
} from "./purchases.service.js";
import { registerSupplierPayment, voidSupplierPayment } from "./supplier-payments.service.js";

/** /api/admin/purchases — adquisiciones a proveedores y su recepción. */
export function createPurchasesRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.PURCHASES_READ);
  const write = requirePermission(PERMISSIONS.PURCHASES_WRITE);
  const receive = requirePermission(PERMISSIONS.PURCHASES_RECEIVE);
  const notFoundMessage = "La adquisición no existe";

  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listPurchases(parseInput(ListPurchasesQuerySchema, request.query)) });
  });
  router.get("/pending-order-items", read, async (_request: Request, response: Response) => {
    response.json({ data: await pendingProcurement() });
  });
  router.post("/", write, async (request: Request, response: Response) => {
    const key = idempotencyKeyOf(request);
    const input = parseInput(CreatePurchaseSchema, request.body, "INVALID_PURCHASE");
    response.status(201).json({ data: await createPurchase(input, key, actorOf(request)) });
  });
  router.post(
    "/proofs",
    write,
    express.raw({ type: () => true, limit: FILE_RULES.PURCHASE_PROOF.maxBytes + 1 }),
    async (request: Request, response: Response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const stored = await uploadFile("PURCHASE_PROOF", body, actorOf(request));
      response.status(201).json({ data: { ...stored, url: `/api/admin/purchases/proofs/${stored.id}` } });
    }
  );
  router.get("/proofs/:fileId", read, async (request: Request, response: Response) => {
    const opened = await openFile(objectIdParam(request, "fileId", "El comprobante no existe"), { publicOnly: false, kinds: ["PURCHASE_PROOF"] });
    response.setHeader("Content-Type", opened.file.contentType);
    response.setHeader("Cache-Control", "private, no-store");
    opened.stream.on("error", () => response.destroy());
    opened.stream.pipe(response);
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getPurchase(objectIdParam(request, "id", notFoundMessage)) });
  });
  router.patch("/:id/eta", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    response.json({ data: await updateEta(id, parseInput(UpdatePurchaseEtaSchema, request.body, "INVALID_ETA"), actorOf(request)) });
  });
  router.post("/:id/proofs", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    const input = parseInput(AttachPurchaseProofSchema, request.body, "INVALID_PROOF");
    response.json({ data: await attachProofs(id, input.proofFileIds, actorOf(request)) });
  });
  router.post("/:id/receive", receive, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    const key = idempotencyKeyOf(request);
    const input = parseInput(ReceivePurchaseSchema, request.body, "INVALID_RECEIPT");
    response.json({ data: await receivePurchase(id, input, key, actorOf(request)) });
  });
  router.post("/:id/cancel", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    const input = parseInput(CancelPurchaseSchema, request.body, "INVALID_CANCELLATION");
    response.json({ data: await cancelPurchase(id, input.reason, actorOf(request)) });
  });
  // Pagos al proveedor (egresos). Momento y forma siguen abiertos (P-09): se registran cuando ocurren.
  router.post("/:id/supplier-payments", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    const key = idempotencyKeyOf(request);
    const input = parseInput(RegisterSupplierPaymentSchema, request.body, "INVALID_SUPPLIER_PAYMENT");
    response.status(201).json({ data: await registerSupplierPayment(id, input, key, actorOf(request)) });
  });
  router.post("/:id/supplier-payments/:paymentId/void", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    const paymentId = objectIdParam(request, "paymentId", "El pago no existe");
    const input = parseInput(VoidSchema, request.body, "INVALID_VOID");
    response.json({ data: await voidSupplierPayment(id, paymentId, input.reason, actorOf(request)) });
  });
  return router;
}
