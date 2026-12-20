import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { lockStudent, visibleStudents } from "@/modules/students/common";
import { studentName } from "@/modules/students/students";
import { forSchool, type SchoolDb } from "@/server/database/school";
import { inBranchScope } from "@/server/tenant/school-context";
import { invoiceBalances } from "./balances";
import {
  addMonths,
  FinanceError,
  lastDayOf,
  monthInput,
  monthOf,
  parse,
  requirePermission,
  today,
  translateDbError,
  uuid,
  type FinanceCtx as Ctx,
} from "./common";

// Monthly invoices (CONTEXT.md). A student is billed for every month in which
// they were in a section, starting with the month they were put in one, at the
// full price from the fee structure. One-off charges waiting for the student
// go on the same invoice. Issued invoices are never changed.

export const DUE_DAY = 10; // of the billing month
export const PAGE_SIZE = 50;
export const MAX_MONTHS_AHEAD = 12;

type Planned = {
  studentId: string;
  name: string;
  admissionNumber: string;
  academicYearId: string;
  lines: { feeCategoryId: string; chargeId: string | null; nameSo: string; nameEn: string; amountCents: number }[];
};
type Plan = {
  toIssue: Planned[];
  // Class levels with students to bill but no monthly price yet.
  missingPrices: { id: string; nameSo: string; nameEn: string }[];
};

// Who would be invoiced for a month, and for what. Used by the preview and by
// issuing itself, so what was previewed is what is billed.
async function plan(db: SchoolDb, ctx: Ctx, branchId: string, month: Date, studentId?: string): Promise<Plan> {
  const monthEnd = lastDayOf(month);
  const inMonth: Prisma.EnrollmentWhereInput = {
    status: { in: ["ACTIVE", "TRANSFERRED", "COMPLETED"] },
    startedOn: { lte: monthEnd },
    OR: [{ endedOn: null }, { endedOn: { gte: month } }],
    section: { academicYear: { startDate: { lte: monthEnd }, endDate: { gte: month } } },
  };
  const students = await db.student.findMany({
    where: {
      AND: [visibleStudents(ctx), studentId ? { id: studentId } : {}],
      branchId,
      status: "ACTIVE",
      enrollments: { some: inMonth },
      invoices: { none: { billingMonth: month } },
    },
    orderBy: { admissionNumber: "asc" },
    include: {
      // Their latest place in that month decides the class level they pay for.
      enrollments: {
        where: inMonth,
        orderBy: [{ startedOn: "desc" }, { createdAt: "desc" }],
        take: 1,
        include: { section: { include: { classLevel: true } } },
      },
      charges: { where: { line: null }, orderBy: { createdAt: "asc" }, include: { feeCategory: true } },
    },
  });
  const prices = await db.feePrice.findMany({
    where: { feeCategory: { kind: "MONTHLY" } },
    orderBy: { feeCategory: { createdAt: "asc" } },
    include: { feeCategory: true },
  });

  const missing = new Map<string, Plan["missingPrices"][number]>();
  const toIssue: Planned[] = [];
  for (const student of students) {
    const { section, academicYearId } = student.enrollments[0];
    const monthly = prices.filter(
      (p) => p.academicYearId === academicYearId && p.classLevelId === section.classLevelId,
    );
    if (monthly.length === 0) {
      const { id, nameSo, nameEn } = section.classLevel;
      missing.set(id, { id, nameSo, nameEn });
      continue;
    }
    toIssue.push({
      studentId: student.id,
      name: studentName(student),
      admissionNumber: student.admissionNumber,
      academicYearId,
      lines: [...monthly.map((p) => ({ ...p, chargeId: null })), ...student.charges.map((c) => ({ ...c, chargeId: c.id }))].map(
        (fee) => ({
          feeCategoryId: fee.feeCategoryId,
          chargeId: fee.chargeId,
          nameSo: fee.feeCategory.nameSo,
          nameEn: fee.feeCategory.nameEn,
          amountCents: fee.amountCents,
        }),
      ),
    });
  }
  return { toIssue, missingPrices: [...missing.values()] };
}

// Locks the Branch's numbering until the transaction ends. Everyone issuing at
// this Branch takes turns here, and the second finds the invoices already there.
async function lockInvoiceNumbers(db: SchoolDb, branchId: string): Promise<number> {
  const [counter] = await db.$queryRaw<{ last_invoice_number: number }[]>`
    INSERT INTO branch_counter (branch_id) VALUES (${branchId}::uuid)
    ON CONFLICT (branch_id) DO UPDATE SET last_invoice_number = branch_counter.last_invoice_number
    RETURNING last_invoice_number`;
  return counter.last_invoice_number;
}

async function issue(db: SchoolDb, ctx: Ctx, branchId: string, month: Date, planned: Planned[]) {
  if (planned.length === 0) return;
  const last = await lockInvoiceNumbers(db, branchId);
  const issuedOn = today(ctx);
  const dueDay = new Date(month.getTime() + (DUE_DAY - 1) * 86_400_000);
  const dueOn = dueDay < issuedOn ? issuedOn : dueDay;
  const invoices = planned.map((p, i) => ({ ...p, id: randomUUID(), number: last + i + 1 }));
  await db.studentInvoice.createMany({
    data: invoices.map(({ id, studentId, academicYearId, number }) => ({
      id,
      branchId,
      studentId,
      academicYearId,
      billingMonth: month,
      number,
      issuedOn,
      dueOn,
      issuedById: ctx.membershipId,
    })),
  });
  await db.invoiceLine.createMany({
    data: invoices.flatMap((invoice) => invoice.lines.map((line) => ({ ...line, invoiceId: invoice.id }))),
  });
  await db.branchCounter.update({ where: { branchId }, data: { lastInvoiceNumber: last + invoices.length } });
}

async function requireBranch(db: SchoolDb, ctx: Ctx, branchId: string) {
  if (!inBranchScope(ctx, branchId)) throw new FinanceError("FORBIDDEN");
  if (!(await db.branch.findUnique({ where: { id: branchId } }))) throw new FinanceError("NOT_FOUND");
}

const batchInput = z.object({ branchId: uuid, month: monthInput });
const total = (planned: Planned[]) => planned.flatMap((p) => p.lines).reduce((sum, l) => sum + l.amountCents, 0);

// What issuing a Branch's invoices for a month would do, changing nothing.
export async function previewInvoices(ctx: Ctx, input: z.input<typeof batchInput>) {
  requirePermission(ctx, "invoice.create");
  const { branchId, month } = parse(batchInput, input);
  return forSchool(ctx.school.id, async (db) => {
    await requireBranch(db, ctx, branchId);
    const { toIssue, missingPrices } = await plan(db, ctx, branchId, month);
    const alreadyIssued = await db.studentInvoice.count({ where: { branchId, billingMonth: month } });
    return { count: toIssue.length, totalCents: total(toIssue), missingPrices, alreadyIssued, tooEarly: isTooEarly(ctx, month) };
  });
}

// A whole Branch can be billed up to next month. Further ahead is only for a
// family that asks to pay early (issueAhead).
const isTooEarly = (ctx: Ctx, month: Date) => month > addMonths(monthOf(today(ctx)), 1);

const issueInput = batchInput.extend({
  expectedCount: z.number().int().min(0),
  expectedTotalCents: z.number().int().min(0),
});

// Issues every invoice the preview showed, all or nothing. Refused while any
// class level being billed has no monthly price, and if the count or total is
// no longer what the Accountant saw (a price changed, a student joined).
export async function issueInvoices(ctx: Ctx, input: z.input<typeof issueInput>) {
  requirePermission(ctx, "invoice.create");
  const { branchId, month, expectedCount, expectedTotalCents } = parse(issueInput, input);
  if (isTooEarly(ctx, month)) throw new FinanceError("TOO_EARLY");
  try {
    return await forSchool(
      ctx.school.id,
      async (db) => {
        await requireBranch(db, ctx, branchId);
        await lockInvoiceNumbers(db, branchId); // before planning, so two people can't both bill
        const { toIssue, missingPrices } = await plan(db, ctx, branchId, month);
        if (missingPrices.length > 0) throw new FinanceError("MISSING_PRICE");
        const totalCents = total(toIssue);
        if (toIssue.length !== expectedCount || totalCents !== expectedTotalCents) throw new FinanceError("CHANGED");
        await issue(db, ctx, branchId, month, toIssue);
        return { count: toIssue.length, totalCents };
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    translateDbError(error, { unique: "CHANGED", foreignKey: "CHANGED" });
  }
}

// Issues one student's next unbilled months early, so a family can pay ahead
// (CONTEXT.md: Paying ahead). Returns the months issued.
export async function issueAhead(ctx: Ctx, studentId: string, months: number): Promise<Date[]> {
  requirePermission(ctx, "invoice.create");
  const count = parse(z.number().int().min(1).max(MAX_MONTHS_AHEAD), months);
  try {
    return await forSchool(ctx.school.id, async (db) => {
      const student = await lockStudent(db, ctx, studentId);
      await lockInvoiceNumbers(db, student.branchId);
      const issued: Date[] = [];
      const first = monthOf(today(ctx));
      for (let i = 0; i < MAX_MONTHS_AHEAD * 2 && issued.length < count; i++) {
        const month = addMonths(first, i);
        const { toIssue, missingPrices } = await plan(db, ctx, student.branchId, month, student.id);
        if (missingPrices.length > 0) throw new FinanceError("MISSING_PRICE");
        if (toIssue.length === 0) continue; // already billed, or outside their academic year
        await issue(db, ctx, student.branchId, month, toIssue);
        issued.push(month);
      }
      if (issued.length === 0) throw new FinanceError("NOTHING_TO_BILL");
      return issued;
    });
  } catch (error) {
    translateDbError(error, { unique: "CHANGED", foreignKey: "CHANGED" });
  }
}

// Adds a one-off fee for a student, at the fee structure's price for their
// class level. It goes on their next invoice.
export async function addCharge(ctx: Ctx, studentId: string, feeCategoryId: string) {
  requirePermission(ctx, "invoice.create");
  parse(uuid, feeCategoryId);
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    const enrollment = await db.enrollment.findFirst({
      where: { studentId: student.id, status: "ACTIVE", section: { academicYear: { endDate: { gte: today(ctx) } } } },
      orderBy: { startedOn: "asc" },
      include: { section: true },
    });
    if (student.status !== "ACTIVE" || !enrollment) throw new FinanceError("NOT_ENROLLED");
    const price = await db.feePrice.findFirst({
      where: {
        academicYearId: enrollment.academicYearId,
        classLevelId: enrollment.section.classLevelId,
        feeCategoryId,
        feeCategory: { kind: "ONE_OFF" },
      },
    });
    if (!price) throw new FinanceError("MISSING_PRICE");
    await db.studentCharge.create({
      data: { studentId: student.id, feeCategoryId, amountCents: price.amountCents, createdById: ctx.membershipId },
    });
  });
}

// Removes a one-off fee that hasn't been invoiced yet.
export async function removeCharge(ctx: Ctx, studentId: string, chargeId: string) {
  requirePermission(ctx, "invoice.create");
  parse(uuid, chargeId);
  try {
    await forSchool(ctx.school.id, async (db) => {
      const student = await lockStudent(db, ctx, studentId);
      const { count } = await db.studentCharge.deleteMany({ where: { id: chargeId, studentId: student.id, line: null } });
      if (count === 0) throw new FinanceError("ALREADY_BILLED");
    });
  } catch (error) {
    translateDbError(error, { foreignKey: "ALREADY_BILLED" });
  }
}

// Adds what each invoice comes to after adjustments, and what is still owed.
async function withBalances<T extends { id: string }>(db: SchoolDb, invoices: T[]) {
  const balances = await invoiceBalances(db, invoices.map((i) => i.id));
  return invoices.map((invoice) => {
    const { billedCents, paidCents, outstandingCents } = balances.get(invoice.id)!;
    return { ...invoice, billedCents, paidCents, outstandingCents };
  });
}

const listInput = z.object({ branchId: uuid, month: monthInput, page: z.coerce.number().int().min(1).max(10_000).catch(1) });

export async function listInvoices(ctx: Ctx, input: { branchId: string; month: string; page?: string | number }) {
  requirePermission(ctx, "finance.report.read");
  const { branchId, month, page } = parse(listInput, { page: 1, ...input });
  if (!inBranchScope(ctx, branchId)) throw new FinanceError("FORBIDDEN");
  const where = { branchId, billingMonth: month };
  return forSchool(ctx.school.id, async (db) => {
    const count = await db.studentInvoice.count({ where });
    const invoices = await db.studentInvoice.findMany({
      where,
      orderBy: { number: "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { student: true },
    });
    return {
      invoices: await withBalances(db, invoices),
      count,
      page,
      pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
    };
  });
}

// A student's invoices with what is owed on each, their payments and
// arrangements, and the one-off fees waiting for their next invoice.
export async function studentAccount(ctx: Ctx, studentId: string) {
  requirePermission(ctx, "finance.report.read");
  parse(uuid, studentId);
  return forSchool(ctx.school.id, async (db) => {
    const student = await db.student.findFirst({ where: { AND: [{ id: studentId }, visibleStudents(ctx)] } });
    if (!student) throw new FinanceError("NOT_FOUND");
    const invoices = await db.studentInvoice.findMany({
      where: { studentId },
      orderBy: { billingMonth: "desc" },
      include: { branch: true },
    });
    const payments = await db.payment.findMany({
      where: { studentId },
      orderBy: [{ receivedOn: "desc" }, { createdAt: "desc" }],
      include: { branch: true },
    });
    const arrangements = await db.paymentArrangement.findMany({
      where: { studentId, revokedAt: null },
      orderBy: { fromMonth: "asc" },
    });
    const waiting = await db.studentCharge.findMany({
      where: { studentId, line: null },
      orderBy: { createdAt: "asc" },
      include: { feeCategory: true },
    });
    return { invoices: await withBalances(db, invoices), payments, arrangements, waiting };
  });
}

// One invoice with everything needed to print it. The fee payer's language
// decides the language of the document (ADR 0008).
export async function getInvoice(ctx: Ctx, invoiceId: string) {
  requirePermission(ctx, "finance.report.read");
  if (!uuid.safeParse(invoiceId).success) return null;
  const invoice = await forSchool(ctx.school.id, async (db) => {
    const found = await db.studentInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        branch: true,
        academicYear: true,
        lines: { orderBy: { id: "asc" } },
        adjustments: { orderBy: { createdAt: "asc" } },
        student: { include: { guardians: { where: { isFeePayer: true }, include: { guardian: true } } } },
      },
    });
    return found && (await withBalances(db, [found]))[0];
  });
  if (!invoice || !inBranchScope(ctx, invoice.branchId)) return null;
  return { ...invoice, feePayer: invoice.student.guardians[0]?.guardian ?? null };
}

export const invoiceNumber = (branchCode: string, number: number) => `${branchCode}-${String(number).padStart(5, "0")}`;
