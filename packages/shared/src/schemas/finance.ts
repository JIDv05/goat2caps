import { z } from "zod";
import { MoneyInputSchema } from "./catalog.js";
import { ObjectIdSchema, PageQuerySchema, ReasonSchema } from "./common.js";
import { PAYMENT_METHODS } from "./orders.js";

export const FINANCIAL_MOVEMENT_TYPE_VALUES = ["CUSTOMER_PAYMENT_IN", "CUSTOMER_REFUND_OUT", "SUPPLIER_PAYMENT_OUT", "EXPENSE_OUT", "REVERSAL"] as const;
export type FinancialMovementTypeValue = (typeof FINANCIAL_MOVEMENT_TYPE_VALUES)[number];
export const FINANCIAL_MOVEMENT_LABELS: Record<FinancialMovementTypeValue, string> = {
  CUSTOMER_PAYMENT_IN: "Abono de cliente",
  CUSTOMER_REFUND_OUT: "Devolución a cliente",
  SUPPLIER_PAYMENT_OUT: "Pago a proveedor",
  EXPENSE_OUT: "Gasto",
  REVERSAL: "Anulación"
};

const DateRange = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional()
};

// --- Gastos ---

export const CreateExpenseSchema = z.object({
  /** Texto libre; la lista oficial de categorías está pendiente (P-16). */
  category: z.string().trim().min(2, "Escribe la categoría").max(60),
  description: z.string().trim().min(3, "Describe el gasto").max(300),
  amount: MoneyInputSchema,
  spentAt: z.iso.date("Fecha inválida"),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(60).optional(),
  supplierId: ObjectIdSchema.optional(),
  proofFileIds: z.array(ObjectIdSchema).max(5).optional()
}).strict();

export const VoidSchema = z.object({ reason: ReasonSchema }).strict();

export const ListExpensesQuerySchema = PageQuerySchema.extend({
  ...DateRange,
  category: z.string().trim().max(60).optional(),
  status: z.enum(["ACTIVE", "VOIDED"]).optional()
});

export interface ExpenseView {
  id: string;
  code: string;
  category: string;
  description: string;
  amountCents: string;
  spentAt: string;
  method: string;
  reference: string | null;
  supplier: { id: string; name: string } | null;
  proofs: Array<{ fileId: string; url: string }>;
  status: "ACTIVE" | "VOIDED";
  voidReason: string | null;
  createdBy: string | null;
  createdAt: string;
}

// --- Pagos a proveedores (registrados cuando ocurren; P-09) ---

export const RegisterSupplierPaymentSchema = z.object({
  amount: MoneyInputSchema,
  paidAt: z.iso.date("Fecha inválida"),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(60).optional(),
  proofFileIds: z.array(ObjectIdSchema).max(5).optional()
}).strict();

export interface SupplierPaymentView {
  id: string;
  amountCents: string;
  paidAt: string;
  method: string;
  reference: string | null;
  proofs: Array<{ fileId: string; url: string }>;
  status: "ACTIVE" | "VOIDED";
  voidReason: string | null;
  recordedBy: string | null;
  createdAt: string;
}

// --- Finanzas ---

export const ListMovementsQuerySchema = PageQuerySchema.extend({
  ...DateRange,
  type: z.enum(FINANCIAL_MOVEMENT_TYPE_VALUES).optional()
});

export const DateRangeQuerySchema = z.object({ ...DateRange });

export interface FinancialMovementView {
  id: string;
  type: FinancialMovementTypeValue;
  direction: "IN" | "OUT";
  amountCents: string;
  occurredAt: string;
  description: string;
  reversesMovementId: string | null;
  reversed: boolean;
  links: { orderId: string | null; purchaseId: string | null; expenseId: string | null };
  recordedBy: string | null;
  createdAt: string;
}

/** Resumen de caja de un periodo (solo dinero real registrado; sin estimaciones). */
export interface FinanceSummaryView {
  from: string;
  to: string;
  customerPaymentsInCents: string;
  customerRefundsOutCents: string;
  supplierPaymentsOutCents: string;
  expensesOutCents: string;
  netCents: string;
  expensesByCategory: Array<{ category: string; amountCents: string }>;
  /** Fotografía actual, no del periodo. */
  outstanding: {
    customerBalancesCents: string;
    pendingVerificationCents: string;
    supplierPayablesCents: string;
  };
}

// --- Dashboard y reportes ---

export interface DashboardView {
  generatedAt: string;
  today: { date: string; verifiedIncomeCents: string; deliveredOrders: number; deliveredAmountCents: string; newOrders: number };
  month: {
    label: string;
    verifiedIncomeCents: string;
    depositsVerifiedCents: string;
    deliveredOrders: number;
    deliveredAmountCents: string;
    /** Precio − costo conocido de lo entregado; las líneas sin costo se cuentan aparte (P-25). */
    estimatedGrossMarginCents: string;
    linesWithoutCost: number;
    cancellations: number;
  };
  orders: { awaitingDeposit: number; inProgress: number; withOnDemand: number; awaitingBalance: number; readyForDelivery: number };
  money: { customerBalancesCents: string; pendingVerificationCents: string; paymentsToVerify: number };
  inventory: { productsInStock: number; unitsAvailable: number; unitsReserved: number };
  topDelivered: Array<{ productId: string; name: string; quantity: number }>;
  topRequested: Array<{ productId: string; name: string; quantity: number }>;
}

export interface SalesReportView {
  from: string;
  to: string;
  deliveredOrders: number;
  deliveredAmountCents: string;
  estimatedGrossMarginCents: string;
  linesWithoutCost: number;
  registeredOrders: number;
  cancelledOrders: number;
  verifiedIncomeCents: string;
  byProduct: Array<{ productId: string; code: string; name: string; delivered: number; requested: number; deliveredAmountCents: string }>;
  byDepartment: Array<{ department: string; deliveredOrders: number }>;
}
