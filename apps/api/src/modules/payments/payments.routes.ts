import express, { Router, type Request, type Response } from "express";
import { FILE_RULES, ListPaymentsQuerySchema, PERMISSIONS, RejectPaymentSchema } from "@goat2caps/shared";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { openFile, uploadFile } from "../files/files.service.js";
import { objectIdParam } from "../params.js";
import { getPayment, listPayments, rejectPayment, verifyPayment } from "./payments.service.js";

/** /api/admin/payments — cola de verificación, comprobantes privados, verificar y rechazar. */
export function createPaymentsRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.PAYMENTS_READ);
  const verify = requirePermission(PERMISSIONS.PAYMENTS_VERIFY);
  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listPayments(parseInput(ListPaymentsQuerySchema, request.query)) });
  });
  router.post(
    "/proofs",
    requirePermission(PERMISSIONS.PAYMENTS_REGISTER),
    express.raw({ type: () => true, limit: FILE_RULES.PAYMENT_PROOF.maxBytes + 1 }),
    async (request: Request, response: Response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const stored = await uploadFile("PAYMENT_PROOF", body, actorOf(request));
      response.status(201).json({ data: { ...stored, url: `/api/admin/payments/proofs/${stored.id}` } });
    }
  );
  router.get("/proofs/:fileId", read, async (request: Request, response: Response) => {
    const opened = await openFile(objectIdParam(request, "fileId", "El comprobante no existe"), { publicOnly: false, kinds: ["PAYMENT_PROOF"] });
    response.setHeader("Content-Type", opened.file.contentType);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Disposition", "inline");
    opened.stream.on("error", () => response.destroy());
    opened.stream.pipe(response);
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getPayment(objectIdParam(request, "id", "El abono no existe")) });
  });
  router.post("/:id/verify", verify, async (request: Request, response: Response) => {
    response.json({ data: await verifyPayment(objectIdParam(request, "id", "El abono no existe"), actorOf(request)) });
  });
  router.post("/:id/reject", verify, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El abono no existe");
    const input = parseInput(RejectPaymentSchema, request.body, "INVALID_REJECTION");
    response.json({ data: await rejectPayment(id, input.reason, actorOf(request)) });
  });
  return router;
}
