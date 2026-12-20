import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { lockStudent } from "@/modules/students/common";
import { forSchool, type SchoolDb } from "@/server/database/school";
import { inBranchScope } from "@/server/tenant/school-context";
import { invoiceBalances, studentBalances, sumOutstanding } from "./balances";
import {
  FinanceError,
  monthInput,
  parse,
  requirePermission,
  today,
  translateDbError,
  uuid,
  type FinanceCtx as Ctx,
} from "./common";
import { parseDollars } from "./money";

// Payments, reversals, adjustments, and payment arrangements (CONTEXT.md).
// Everything that changes what a student owes locks the student first, so two
// people can't act on the same balance at once. Nothing posted is ever edited.

export const METHODS = ["CASH", "MOBILE_MONEY", "BANK_TRANSFER"] as const;
export const PROVIDERS = ["EVC_PLUS", "ZAAD", "SAHAL", "EDAHAB"] as const;

const reference = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9./-]{2,49}$/);
const methodInput = z.discriminatedUnion("method", [
  z.object({ method: z.literal("CASH") }),
  z.object({ method: z.literal("MOBILE_MONEY"), mobileProvider: z.enum(PROVIDERS), reference }),
  z.object({ method: z.literal("BANK_TRANSFER"), reference }),
]);
const paymentInput = z.object({
  amount: z.string(),
  // What the Accountant saw the student owed. If it has changed, the payment is
  // refused, which also stops a double click from recording it twice.
  expectedOutstandingCents: z.number().int().min(0),
});

export type PaymentInput = z.input<typeof paymentInput> & {
  method: string;
  mobileProvider?: string;
  reference?: string;
};

async function takeReceiptNumber(db: SchoolDb, branchId: string): Promise<number> {
  const [row] = await db.$queryRaw<{ last_receipt_number: number }[]>`
    INSERT INTO branch_counter (branch_id, last_receipt_number) VALUES (${branchId}::uuid, 1)
    ON CONFLICT (branch_id) DO UPDATE SET last_receipt_number = branch_counter.last_receipt_number + 1
    RETURNING last_receipt_number`;
  return row.last_receipt_number;
}

// Records money received today for one student. It pays their oldest invoices
// first. Each must be paid in full, unless an arrangement covers the last one.
export async function recordPayment(ctx: Ctx, studentId: string, input: PaymentInput): Promise<{ paymentId: string }> {
  requirePermission(ctx, "payment.record");
  const { amount, expectedOutstandingCents } = parse(paymentInput, input);
  const amountCents = parseDollars(amount);
  if (amountCents === null) throw new FinanceError("INVALID_AMOUNT");
  const how = parse(methodInput, input, input.method === "CASH" ? "INVALID_INPUT" : "INVALID_REFERENCE");

  try {
    return await forSchool(ctx.school.id, async (db) => {
      const student = await lockStudent(db, ctx, studentId);
      const owed = (await studentBalances(db, student.id)).filter(
        (b) => b.outstandingCents > 0 && inBranchScope(ctx, b.branchId),
      );
      if (sumOutstanding(owed) !== expectedOutstandingCents) throw new FinanceError("CHANGED");
      if (owed.length === 0) throw new FinanceError("NOTHING_OWED");

      // Money belongs to one Branch. Invoices at two Branches are only possible
      // after a reversal at the old one; the oldest Branch is paid first.
      const branchId = owed[0].branchId;
      const invoices = owed.filter((b) => b.branchId === branchId);
      if (amountCents > sumOutstanding(invoices)) throw new FinanceError("MORE_THAN_OWED");

      const allocations: { invoiceId: string; amountCents: number; arrangementId: string | null }[] = [];
      let left = amountCents;
      for (const invoice of invoices) {
        if (left === 0) break;
        const part = Math.min(left, invoice.outstandingCents);
        let arrangementId: string | null = null;
        if (part < invoice.outstandingCents) {
          const arrangement = await db.paymentArrangement.findFirst({
            where: {
              studentId: student.id,
              revokedAt: null,
              fromMonth: { lte: invoice.billingMonth },
              untilMonth: { gte: invoice.billingMonth },
            },
          });
          if (!arrangement) throw new FinanceError("PARTIAL_NOT_ALLOWED");
          arrangementId = arrangement.id;
        }
        allocations.push({ invoiceId: invoice.invoiceId, amountCents: part, arrangementId });
        left -= part;
      }

      const paymentId = randomUUID();
      await db.payment.create({
        data: {
          id: paymentId,
          branchId,
          studentId: student.id,
          receiptNumber: await takeReceiptNumber(db, branchId),
          amountCents,
          method: how.method,
          mobileProvider: how.method === "MOBILE_MONEY" ? how.mobileProvider : null,
          reference: how.method === "CASH" ? null : how.reference,
          receivedOn: today(ctx),
          recordedById: ctx.membershipId,
        },
      });
      await db.paymentAllocation.createMany({ data: allocations.map((a) => ({ ...a, paymentId })) });
      return { paymentId };
    });
  } catch (error) {
    translateDbError(error, { unique: "REFERENCE_USED" });
  }
}

const reasonInput = z.string().trim().min(3).max(500);

// Cancels a payment recorded by mistake: the invoices it paid are owed again,
// and the payment stays visible with the reason. School Administrators only,
// so whoever takes the cash can't also remove the record of it.
export async function reversePayment(ctx: Ctx, paymentId: string, reason: string) {
  requirePermission(ctx, "payment.reverse");
  parse(uuid, paymentId);
  const reversalReason = parse(reasonInput, reason, "REASON_REQUIRED");
  await forSchool(ctx.school.id, async (db) => {
    const payment = await db.payment.findUnique({ where: { id: paymentId } });
    if (!payment || !inBranchScope(ctx, payment.branchId)) throw new FinanceError("NOT_FOUND");
    await lockStudent(db, ctx, payment.studentId);
    const { count } = await db.payment.updateMany({
      where: { id: paymentId, reversedOn: null },
      data: { reversedOn: today(ctx), reversedAt: new Date(), reversedById: ctx.membershipId, reversalReason },
    });
    if (count === 0) throw new FinanceError("ALREADY_REVERSED");
  });
}

const adjustmentInput = z.object({
  amount: z.string(),
  direction: z.enum(["ADD", "TAKE_OFF"]),
  reason: z.string(),
});

// Corrects a mistake on an issued invoice. It can't take off more than is
// still owed: if too much was already paid, reverse the payment first.
export async function adjustInvoice(ctx: Ctx, invoiceId: string, input: z.input<typeof adjustmentInput>) {
  requirePermission(ctx, "invoice.adjust");
  parse(uuid, invoiceId);
  const { amount, direction, reason } = parse(adjustmentInput, input);
  const cents = parseDollars(amount);
  if (cents === null) throw new FinanceError("INVALID_AMOUNT");
  const why = parse(reasonInput, reason, "REASON_REQUIRED");
  await forSchool(ctx.school.id, async (db) => {
    const invoice = await db.studentInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice || !inBranchScope(ctx, invoice.branchId)) throw new FinanceError("NOT_FOUND");
    await lockStudent(db, ctx, invoice.studentId);
    const balance = (await invoiceBalances(db, [invoiceId])).get(invoiceId)!;
    if (direction === "TAKE_OFF" && cents > balance.outstandingCents) throw new FinanceError("MORE_THAN_OWED");
    await db.financialAdjustment.create({
      data: {
        invoiceId,
        amountCents: direction === "ADD" ? cents : -cents,
        reason: why,
        madeById: ctx.membershipId,
      },
    });
  });
}

const arrangementInput = z.object({ fromMonth: monthInput, untilMonth: monthInput, reason: z.string() });

// Allows one family to pay invoices for these months in parts.
export async function createArrangement(ctx: Ctx, studentId: string, input: z.input<typeof arrangementInput>) {
  requirePermission(ctx, "arrangement.approve");
  const { fromMonth, untilMonth, reason } = parse(arrangementInput, input);
  if (fromMonth > untilMonth) throw new FinanceError("INVALID_MONTHS");
  const why = parse(reasonInput, reason, "REASON_REQUIRED");
  try {
    await forSchool(ctx.school.id, async (db) => {
      const student = await lockStudent(db, ctx, studentId);
      await db.paymentArrangement.create({
        data: { studentId: student.id, fromMonth, untilMonth, reason: why, approvedById: ctx.membershipId },
      });
    });
  } catch (error) {
    translateDbError(error, { exclusion: "ARRANGEMENT_OVERLAPS" });
  }
}

// Ends an arrangement. Part payments already made under it stay as they are.
export async function revokeArrangement(ctx: Ctx, studentId: string, arrangementId: string) {
  requirePermission(ctx, "arrangement.approve");
  parse(uuid, arrangementId);
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    const { count } = await db.paymentArrangement.updateMany({
      where: { id: arrangementId, studentId: student.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedById: ctx.membershipId },
    });
    if (count === 0) throw new FinanceError("NOT_FOUND");
  });
}

// One payment with everything needed to print its receipt, in the fee payer's
// language (ADR 0008).
export async function getReceipt(ctx: Ctx, paymentId: string) {
  requirePermission(ctx, "finance.report.read");
  if (!uuid.safeParse(paymentId).success) return null;
  const payment = await forSchool(ctx.school.id, (db) =>
    db.payment.findUnique({
      where: { id: paymentId },
      include: {
        branch: true,
        student: { include: { guardians: { where: { isFeePayer: true }, include: { guardian: true } } } },
        allocations: { include: { invoice: true }, orderBy: { invoice: { billingMonth: "asc" } } },
      },
    }),
  );
  if (!payment || !inBranchScope(ctx, payment.branchId)) return null;
  return { ...payment, feePayer: payment.student.guardians[0]?.guardian ?? null };
}
