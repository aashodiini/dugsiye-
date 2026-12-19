import "server-only";
import { z } from "zod";
import { forSchool } from "@/server/database/school";
import { inBranchScope, type SchoolContext } from "@/server/tenant/school-context";
import { AcademicError, translateDbError } from "./common";

// The School calendar (CONTEXT.md): weekly days off, plus closures for the
// whole School or one Branch. openDays() is what the timetable and the
// unmarked-lesson report use to know when lessons are expected.

type Ctx = Pick<SchoolContext, "school" | "can" | "branchIds">;

// ISO weekdays: 1 = Monday … 7 = Sunday. Used until a School sets its own.
export const DEFAULT_DAYS_OFF = [5]; // Friday

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 400; // a little over one academic year

const uuid = z.uuid();
const date = z.iso.date();
const name = z.string().trim().min(1).max(100);
const daysOffInput = z.array(z.number().int().min(1).max(7));
const closureInput = z.object({
  branchId: uuid.nullable(),
  nameSo: name,
  nameEn: name,
  startDate: date,
  endDate: date,
});

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const isoWeekday = (d: Date) => d.getUTCDay() || 7;

function requireManage(ctx: Ctx) {
  if (!ctx.can("calendar.manage")) throw new AcademicError("FORBIDDEN");
}

// A whole-School closure affects every Branch, so only School-wide staff may
// add or remove one.
function requireClosureScope(ctx: Ctx, branchId: string | null) {
  const allowed = branchId === null ? ctx.branchIds.length === 0 : inBranchScope(ctx, branchId);
  if (!allowed) throw new AcademicError("FORBIDDEN");
}

export async function weeklyDaysOff(ctx: Ctx): Promise<number[]> {
  const week = await forSchool(ctx.school.id, (db) => db.schoolWeek.findUnique({ where: { schoolId: ctx.school.id } }));
  return week?.daysOff ?? DEFAULT_DAYS_OFF;
}

export async function setWeeklyDaysOff(ctx: Ctx, days: number[]) {
  requireManage(ctx);
  requireClosureScope(ctx, null);
  const parsed = daysOffInput.safeParse(days);
  if (!parsed.success) throw new AcademicError("INVALID_INPUT");
  const daysOff = [...new Set(parsed.data)].sort((a, b) => a - b);
  if (daysOff.length === 7) throw new AcademicError("NO_OPEN_DAYS");
  try {
    await forSchool(ctx.school.id, (db) =>
      db.schoolWeek.upsert({
        where: { schoolId: ctx.school.id },
        create: { daysOff },
        update: { daysOff },
      }),
    );
  } catch (error) {
    translateDbError(error);
  }
}

// Whole-School closures, and those of the Branches the viewer can see.
export async function listClosures(ctx: Ctx) {
  const closures = await forSchool(ctx.school.id, (db) =>
    db.closure.findMany({ orderBy: [{ startDate: "asc" }, { createdAt: "asc" }], include: { branch: true } }),
  );
  return closures.filter((c) => c.branchId === null || inBranchScope(ctx, c.branchId));
}

export async function createClosure(ctx: Ctx, input: z.input<typeof closureInput>) {
  requireManage(ctx);
  const parsed = closureInput.safeParse(input);
  if (!parsed.success) throw new AcademicError("INVALID_INPUT");
  const { branchId, nameSo, nameEn, startDate, endDate } = parsed.data;
  if (startDate > endDate) throw new AcademicError("INVALID_DATES");
  requireClosureScope(ctx, branchId);
  try {
    return await forSchool(ctx.school.id, async (db) => {
      // RLS hides other Schools' Branches, so a foreign id is simply not found.
      if (branchId && !(await db.branch.findUnique({ where: { id: branchId } }))) throw new AcademicError("NOT_FOUND");
      return db.closure.create({
        data: { branchId, nameSo, nameEn, startDate: toDate(startDate), endDate: toDate(endDate) },
      });
    });
  } catch (error) {
    translateDbError(error);
  }
}

export async function deleteClosure(ctx: Ctx, closureId: string) {
  requireManage(ctx);
  if (!uuid.safeParse(closureId).success) throw new AcademicError("INVALID_INPUT");
  try {
    await forSchool(ctx.school.id, async (db) => {
      const closure = await db.closure.findUnique({ where: { id: closureId } });
      if (!closure) throw new AcademicError("NOT_FOUND");
      requireClosureScope(ctx, closure.branchId);
      await db.closure.delete({ where: { id: closureId } });
    });
  } catch (error) {
    translateDbError(error);
  }
}

// The dates (YYYY-MM-DD, both ends included) on which one Branch is open.
export async function openDays(ctx: Ctx, branchId: string, from: string, to: string): Promise<string[]> {
  if (!uuid.safeParse(branchId).success || !date.safeParse(from).success || !date.safeParse(to).success) {
    throw new AcademicError("INVALID_INPUT");
  }
  const [start, end] = [toDate(from), toDate(to)];
  if (start > end) throw new AcademicError("INVALID_DATES");
  if ((end.getTime() - start.getTime()) / DAY_MS > MAX_RANGE_DAYS) throw new AcademicError("INVALID_INPUT");
  if (!inBranchScope(ctx, branchId)) throw new AcademicError("FORBIDDEN");

  const { daysOff, closures } = await forSchool(ctx.school.id, async (db) => {
    if (!(await db.branch.findUnique({ where: { id: branchId } }))) throw new AcademicError("NOT_FOUND");
    const week = await db.schoolWeek.findUnique({ where: { schoolId: ctx.school.id } });
    const closures = await db.closure.findMany({
      where: { OR: [{ branchId: null }, { branchId }], startDate: { lte: end }, endDate: { gte: start } },
    });
    return { daysOff: week?.daysOff ?? DEFAULT_DAYS_OFF, closures };
  });

  const open: string[] = [];
  for (let day = start; day <= end; day = new Date(day.getTime() + DAY_MS)) {
    if (daysOff.includes(isoWeekday(day))) continue;
    if (closures.some((c) => c.startDate <= day && c.endDate >= day)) continue;
    open.push(toIso(day));
  }
  return open;
}
