import "server-only";
import { z } from "zod";
import { forSchool, type SchoolDb } from "@/server/database/school";
import type { SchoolContext } from "@/server/tenant/school-context";
import { AcademicError, translateDbError } from "./common";
import { todayIn } from "./years";

// Enrollment periods (CONTEXT.md): the only times new students are admitted,
// set by the School Administrator and the same for every Branch. There are no
// exceptions by role: to admit someone else, open another period.

type Ctx = Pick<SchoolContext, "school" | "can" | "branchIds">;

const date = z.iso.date();
const input = z.object({ startDate: date, endDate: date });
const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function requireManage(ctx: Ctx) {
  // The same for every Branch, so only School-wide staff may change them.
  if (!ctx.can("academic.manage") || ctx.branchIds.length > 0) throw new AcademicError("FORBIDDEN");
}

export async function listEnrollmentPeriods(ctx: Ctx) {
  return forSchool(ctx.school.id, (db) => db.enrollmentPeriod.findMany({ orderBy: { startDate: "asc" } }));
}

export async function createEnrollmentPeriod(ctx: Ctx, dates: z.input<typeof input>) {
  requireManage(ctx);
  const parsed = input.safeParse(dates);
  if (!parsed.success) throw new AcademicError("INVALID_INPUT");
  const { startDate, endDate } = parsed.data;
  if (startDate > endDate) throw new AcademicError("INVALID_DATES");
  try {
    return await forSchool(ctx.school.id, (db) =>
      db.enrollmentPeriod.create({ data: { startDate: toDate(startDate), endDate: toDate(endDate) } }),
    );
  } catch (error) {
    translateDbError(error);
  }
}

// Deleting the open period closes registration at once.
export async function deleteEnrollmentPeriod(ctx: Ctx, periodId: string) {
  requireManage(ctx);
  if (!z.uuid().safeParse(periodId).success) throw new AcademicError("INVALID_INPUT");
  const { count } = await forSchool(ctx.school.id, (db) => db.enrollmentPeriod.deleteMany({ where: { id: periodId } }));
  if (count === 0) throw new AcademicError("NOT_FOUND");
}

// For use inside a registration's own transaction.
export async function isAdmitting(db: SchoolDb, school: { timezone: string }): Promise<boolean> {
  const today = toDate(todayIn(school.timezone));
  return (await db.enrollmentPeriod.count({ where: { startDate: { lte: today }, endDate: { gte: today } } })) > 0;
}

// Is registration open today, and if not, when does it next open?
export async function admissionStatus(ctx: Ctx): Promise<{ open: boolean; nextStart: Date | null }> {
  const today = toDate(todayIn(ctx.school.timezone));
  return forSchool(ctx.school.id, async (db) => {
    if (await isAdmitting(db, ctx.school)) return { open: true, nextStart: null };
    const next = await db.enrollmentPeriod.findFirst({
      where: { startDate: { gt: today } },
      orderBy: { startDate: "asc" },
    });
    return { open: false, nextStart: next?.startDate ?? null };
  });
}
