import "server-only";
import { z } from "zod";
import { forSchool } from "@/server/database/school";
import { inBranchScope } from "@/server/tenant/school-context";
import { FinanceError, parse, requirePermission, toDate, today, uuid, type FinanceCtx as Ctx } from "./common";

// Who owes what, and each day's money (CONTEXT.md: Branch cash, Daily cash).

export const PAGE_SIZE = 50;

function requireBranch(ctx: Ctx, branchId: string) {
  requirePermission(ctx, "finance.report.read");
  parse(uuid, branchId);
  if (!inBranchScope(ctx, branchId)) throw new FinanceError("FORBIDDEN");
}

export type Debt = {
  studentId: string;
  admissionNumber: string;
  name: string;
  outstandingCents: number;
  overdueCents: number; // past its due date
  oldestMonth: Date;
  feePayer: string | null;
  phoneNumber: string | null;
};

// Every student who owes this Branch money, most overdue first. Includes
// students who have left.
export async function debts(ctx: Ctx, branchId: string, page = 1) {
  requireBranch(ctx, branchId);
  const p = z.coerce.number().int().min(1).max(10_000).catch(1).parse(page);
  const now = today(ctx);
  return forSchool(ctx.school.id, async (db) => {
    const [totals] = await db.$queryRaw<{ students: number; outstandingCents: number; overdueCents: number }[]>`
      SELECT count(DISTINCT student_id)::int AS students,
             coalesce(sum(outstanding_cents), 0)::float8 AS "outstandingCents",
             coalesce(sum(outstanding_cents) FILTER (WHERE due_on < ${now}::date), 0)::float8 AS "overdueCents"
      FROM invoice_balance WHERE branch_id = ${branchId}::uuid AND outstanding_cents > 0`;
    const rows = await db.$queryRaw<Debt[]>`
      SELECT s.id AS "studentId", s.admission_number AS "admissionNumber",
             concat_ws(' ', s.given_name, s.father_name, s.grandfather_name, s.great_grandfather_name) AS name,
             d.outstanding AS "outstandingCents", d.overdue AS "overdueCents", d.oldest AS "oldestMonth",
             g.full_name AS "feePayer", g.phone_number AS "phoneNumber"
      FROM (
        SELECT student_id, sum(outstanding_cents)::int AS outstanding, min(billing_month) AS oldest,
               coalesce(sum(outstanding_cents) FILTER (WHERE due_on < ${now}::date), 0)::int AS overdue
        FROM invoice_balance WHERE branch_id = ${branchId}::uuid AND outstanding_cents > 0
        GROUP BY student_id
      ) d
      JOIN student s ON s.id = d.student_id
      LEFT JOIN guardian_student gs ON gs.student_id = s.id AND gs.is_fee_payer
      LEFT JOIN guardian g ON g.id = gs.guardian_id
      ORDER BY d.overdue DESC, d.outstanding DESC, s.admission_number
      LIMIT ${PAGE_SIZE} OFFSET ${(p - 1) * PAGE_SIZE}`;
    return { ...totals, rows, page: p, pages: Math.max(1, Math.ceil(totals.students / PAGE_SIZE)) };
  });
}

// One day's payments at a Branch, and any reversals made that day. A payment
// reversed later still counts on the day it was received, so a day that has
// been closed never changes; the reversal shows on its own day.
export async function dailyCash(ctx: Ctx, branchId: string, day: string) {
  requireBranch(ctx, branchId);
  const date = toDate(parse(z.iso.date(), day));
  return forSchool(ctx.school.id, async (db) => {
    const include = { student: true } as const;
    const received = await db.payment.findMany({
      where: { branchId, receivedOn: date },
      orderBy: { receiptNumber: "asc" },
      include,
    });
    const reversed = await db.payment.findMany({
      where: { branchId, reversedOn: date },
      orderBy: { receiptNumber: "asc" },
      include,
    });
    const totals = new Map<string, number>();
    const add = (p: { method: string; mobileProvider: string | null; amountCents: number }, sign: 1 | -1) => {
      const key = p.mobileProvider ?? p.method;
      totals.set(key, (totals.get(key) ?? 0) + sign * p.amountCents);
    };
    received.forEach((p) => add(p, 1));
    reversed.forEach((p) => add(p, -1));
    return {
      received,
      reversed,
      byMethod: [...totals].map(([method, cents]) => ({ method, cents })),
      totalCents: [...totals.values()].reduce((a, b) => a + b, 0),
    };
  });
}
