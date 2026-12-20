import "server-only";
import type { SchoolDb } from "@/server/database/school";

// Outstanding balances (CONTEXT.md), always calculated by the invoice_balance
// view from invoice lines, adjustments, and payments that weren't reversed.
// Takes an open transaction, so other modules can check a balance and act on
// it in one step.

export type InvoiceBalance = {
  invoiceId: string;
  branchId: string;
  billingMonth: Date;
  dueOn: Date;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
};

// Oldest month first.
export async function studentBalances(db: SchoolDb, studentId: string): Promise<InvoiceBalance[]> {
  return db.$queryRaw<InvoiceBalance[]>`
    SELECT invoice_id AS "invoiceId", branch_id AS "branchId", billing_month AS "billingMonth", due_on AS "dueOn",
           billed_cents AS "billedCents", paid_cents AS "paidCents", outstanding_cents AS "outstandingCents"
    FROM invoice_balance WHERE student_id = ${studentId}::uuid ORDER BY billing_month`;
}

export async function invoiceBalances(db: SchoolDb, invoiceIds: string[]): Promise<Map<string, InvoiceBalance>> {
  if (invoiceIds.length === 0) return new Map();
  const rows = await db.$queryRaw<InvoiceBalance[]>`
    SELECT invoice_id AS "invoiceId", branch_id AS "branchId", billing_month AS "billingMonth", due_on AS "dueOn",
           billed_cents AS "billedCents", paid_cents AS "paidCents", outstanding_cents AS "outstandingCents"
    FROM invoice_balance WHERE invoice_id = ANY(${invoiceIds}::uuid[])`;
  return new Map(rows.map((r) => [r.invoiceId, r]));
}

export const sumOutstanding = (balances: InvoiceBalance[]) => balances.reduce((sum, b) => sum + b.outstandingCents, 0);
