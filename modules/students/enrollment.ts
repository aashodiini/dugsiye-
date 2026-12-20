import "server-only";
import { z } from "zod";
import { studentBalances, sumOutstanding } from "@/modules/finance/balances";
import { forSchool, type SchoolDb } from "@/server/database/school";
import { inBranchScope } from "@/server/tenant/school-context";
import {
  lockStudent,
  parse,
  requirePermission,
  StudentError,
  today,
  translateUnique,
  uuid,
  type StudentCtx as Ctx,
} from "./common";

// Enrollment, Branch transfer, and leaving (CONTEXT.md: Enrollment, Branch
// transfer). Nothing is overwritten: a move closes the old enrollment and
// opens a new one. Years that have already ended are history and are left alone.

const later = (a: Date, b: Date) => (a > b ? a : b);

// Sections of years that haven't ended, at the Branches the caller can use.
export async function enrollableSections(ctx: Ctx) {
  const now = today(ctx);
  const sections = await forSchool(ctx.school.id, (db) =>
    db.section.findMany({
      where: { academicYear: { endDate: { gte: now } } },
      orderBy: [{ academicYear: { startDate: "asc" } }, { classLevel: { levelOrder: "asc" } }, { letter: "asc" }],
      include: { academicYear: true, classLevel: true },
    }),
  );
  return sections.filter((s) => inBranchScope(ctx, s.branchId));
}

// Puts a student (whose row the caller has locked or just created) into a
// section at their Branch, closing any other active enrollment in that year.
export async function placeInSection(
  db: SchoolDb,
  ctx: Ctx,
  student: { id: string; branchId: string },
  sectionId: string,
) {
  const section = await db.section.findUnique({ where: { id: sectionId }, include: { academicYear: true } });
  if (!section) throw new StudentError("SECTION_NOT_FOUND");
  if (section.branchId !== student.branchId) throw new StudentError("SECTION_AT_OTHER_BRANCH");
  const now = today(ctx);
  if (section.academicYear.endDate < now) throw new StudentError("YEAR_ENDED");

  const current = await db.enrollment.findFirst({
    where: { studentId: student.id, academicYearId: section.academicYearId, status: "ACTIVE" },
  });
  if (current?.sectionId === sectionId) throw new StudentError("ALREADY_IN_SECTION");
  if (current) {
    await db.enrollment.update({
      where: { id: current.id },
      data: { status: "TRANSFERRED", endedOn: later(now, current.startedOn) },
    });
  }
  await db.enrollment.create({
    data: {
      studentId: student.id,
      sectionId,
      academicYearId: section.academicYearId,
      startedOn: later(now, section.academicYear.startDate),
    },
  });
}

// Closes every active enrollment in years that haven't ended.
async function closeCurrentEnrollments(db: SchoolDb, ctx: Ctx, studentId: string, status: "TRANSFERRED" | "WITHDRAWN") {
  const now = today(ctx);
  const active = await db.enrollment.findMany({
    where: { studentId, status: "ACTIVE", section: { academicYear: { endDate: { gte: now } } } },
  });
  for (const enrollment of active) {
    await db.enrollment.update({
      where: { id: enrollment.id },
      data: { status, endedOn: later(now, enrollment.startedOn) },
    });
  }
}

// Enrolls a student in a section at their own Branch, or moves them to it.
export async function enrollStudent(ctx: Ctx, studentId: string, sectionId: string) {
  requirePermission(ctx, "enrollment.manage");
  parse(uuid, sectionId);
  try {
    await forSchool(ctx.school.id, async (db) => {
      const student = await lockStudent(db, ctx, studentId);
      if (student.status !== "ACTIVE") throw new StudentError("NOT_ACTIVE");
      await placeInSection(db, ctx, student, sectionId);
    });
  } catch (error) {
    translateUnique(error, "ALREADY_IN_SECTION");
  }
}

// Moves a student to another Branch, keeping their identity and history, and
// into a section there if one is given. They must owe nothing first, including
// invoices issued early (CONTEXT.md: Branch transfer).
export async function transferStudent(ctx: Ctx, studentId: string, input: { branchId: string; sectionId: string | null }) {
  requirePermission(ctx, "student.transfer");
  const { branchId, sectionId } = parse(z.object({ branchId: uuid, sectionId: uuid.nullable() }), input);
  if (!inBranchScope(ctx, branchId)) throw new StudentError("FORBIDDEN");
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    if (student.status !== "ACTIVE") throw new StudentError("NOT_ACTIVE");
    if (student.branchId === branchId) throw new StudentError("SAME_BRANCH");
    if (!(await db.branch.findUnique({ where: { id: branchId } }))) throw new StudentError("NOT_FOUND");
    if (sumOutstanding(await studentBalances(db, student.id)) > 0) throw new StudentError("OWES_MONEY");

    await closeCurrentEnrollments(db, ctx, student.id, "TRANSFERRED");
    const moved = await db.student.update({ where: { id: student.id }, data: { branchId } });
    if (sectionId) await placeInSection(db, ctx, moved, sectionId);
  });
}

const reasonInput = z.string().trim().min(1).max(500);

// The student leaves the School. Their record and history stay.
export async function withdrawStudent(ctx: Ctx, studentId: string, reason: string) {
  requirePermission(ctx, "student.update");
  const leftReason = parse(reasonInput, reason, "REASON_REQUIRED");
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    if (student.status !== "ACTIVE") throw new StudentError("NOT_ACTIVE");
    await closeCurrentEnrollments(db, ctx, student.id, "WITHDRAWN");
    await db.student.update({
      where: { id: student.id },
      data: { status: "WITHDRAWN", leftOn: today(ctx), leftReason },
    });
  });
}

// A student who left comes back. They still need enrolling in a section.
export async function readmitStudent(ctx: Ctx, studentId: string) {
  requirePermission(ctx, "student.update");
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    if (student.status !== "WITHDRAWN") throw new StudentError("NOT_WITHDRAWN");
    await db.student.update({ where: { id: student.id }, data: { status: "ACTIVE", leftOn: null, leftReason: null } });
  });
}
