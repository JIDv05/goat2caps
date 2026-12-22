import type { ClientSession, Types } from "mongoose";
import { conflict, notFound } from "../errors/app-error.js";
import { FinancialMovementModel, type FinancialMovementRecord } from "../models/index.js";
import type { Actor } from "./audit.js";

/** Registra un movimiento en el libro (solo inserción). */
export async function recordMovement(
  input: Omit<FinancialMovementRecord, "createdAt" | "recordedBy" | "orderId" | "paymentId" | "purchaseId" | "expenseId" | "reversesMovementId">
    & Partial<Pick<FinancialMovementRecord, "orderId" | "paymentId" | "purchaseId" | "expenseId" | "reversesMovementId">>,
  actor: Actor,
  session: ClientSession
) {
  const [movement] = await FinancialMovementModel.create([{
    orderId: null, paymentId: null, purchaseId: null, expenseId: null, reversesMovementId: null,
    ...input,
    recordedBy: actor.userId
  }], { session });
  if (!movement) throw new Error("Financial movement was not created");
  return movement;
}

/**
 * Anula un movimiento con otro de signo contrario (ADR-08): el original no se toca. El índice
 * único sobre `reversesMovementId` impide anular dos veces.
 */
export async function reverseMovement(movementId: Types.ObjectId, reason: string, actor: Actor, session: ClientSession) {
  const original = await FinancialMovementModel.findById(movementId).session(session).lean();
  if (!original) throw notFound("El movimiento no existe");
  if (original.type === "REVERSAL") throw conflict("CANNOT_REVERSE_REVERSAL", "Una anulación no se anula");
  if (await FinancialMovementModel.exists({ reversesMovementId: original._id }).session(session)) {
    throw conflict("ALREADY_REVERSED", "Ese movimiento ya fue anulado");
  }
  return recordMovement({
    type: "REVERSAL",
    direction: original.direction === "IN" ? "OUT" : "IN",
    amountCents: original.amountCents,
    occurredAt: new Date(),
    orderId: original.orderId,
    paymentId: null,
    purchaseId: original.purchaseId,
    expenseId: original.expenseId,
    description: `Anulación: ${original.description} — ${reason}`,
    idempotencyKey: `reversal:${original._id.toString()}`,
    reversesMovementId: original._id
  }, actor, session);
}

/** Inicio de un día en Honduras (UTC-6, sin horario de verano). */
export function hondurasDayStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00-06:00`);
}

/** Fecha de hoy en Honduras como AAAA-MM-DD. */
export function hondurasToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Tegucigalpa" }).format(now);
}

/** Rango [desde, hasta) en horas de Honduras; por defecto, el mes en curso. */
export function hondurasRange(from?: string, to?: string, now = new Date()): { from: string; to: string; start: Date; end: Date } {
  const today = hondurasToday(now);
  const fromDate = from ?? `${today.slice(0, 7)}-01`;
  const toDate = to ?? today;
  const end = new Date(hondurasDayStart(toDate).getTime() + 86_400_000);
  return { from: fromDate, to: toDate, start: hondurasDayStart(fromDate), end };
}
