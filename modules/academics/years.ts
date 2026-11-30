import "server-only";
import { z } from "zod";
import { forSchool } from "@/server/database/school";
import type { SchoolContext } from "@/server/tenant/school-context";
import { dbErrorCode } from "@/server/database/errors";

// Academic years and terms (CONTEXT.md). The date rules live in the database
// (no overlaps, terms inside their year); this service validates input, checks
// the permission, and turns rule violations into error codes for the UI.

export class AcademicError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

type Ctx = Pick<SchoolContext, "school" | "can">;

const date = z.iso.date();
const yearInput = z.object({
  name: z.string().trim().min(1).max(50),
  startDate: date,
  endDate: date,
});
const termInput = z.object({
  academicYearId: z.uuid(),
  nameSo: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
  startDate: date,
  endDate: date,
});

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function requireManage(ctx: Ctx) {
  if (!ctx.can("academic.manage")) throw new AcademicError("FORBIDDEN");
}

function translate(error: unknown): never {
  switch (dbErrorCode(error)) {
    case "23P01":
      throw new AcademicError("DATES_OVERLAP");
    case "23514":
      throw new AcademicError(String(error).includes("TERM_OUTSIDE_YEAR") ? "TERM_OUTSIDE_YEAR" : "INVALID_DATES");
    case "23505":
      throw new AcademicError("NAME_TAKEN");
    case "23503":
      throw new AcademicError("IN_USE");
  }
  throw error;
}

export async function listAcademicYears(ctx: Ctx) {
  return forSchool(ctx.school.id, (db) =>
    db.academicYear.findMany({
      orderBy: { startDate: "desc" },
      include: { terms: { orderBy: { startDate: "asc" } } },
    }),
  );
}

// The year containing `today` (a YYYY-MM-DD date in the School's time zone).
export async function currentAcademicYear(ctx: Ctx, today = todayIn(ctx.school.timezone)) {
  const day = toDate(today);
  return forSchool(ctx.school.id, (db) =>
    db.academicYear.findFirst({ where: { startDate: { lte: day }, endDate: { gte: day } } }),
  );
}

export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

export async function createAcademicYear(ctx: Ctx, input: z.input<typeof yearInput>) {
  requireManage(ctx);
  const parsed = yearInput.safeParse(input);
  if (!parsed.success) throw new AcademicError("INVALID_INPUT");
  const { name, startDate, endDate } = parsed.data;
  if (startDate > endDate) throw new AcademicError("INVALID_DATES");
  try {
    return await forSchool(ctx.school.id, (db) =>
      db.academicYear.create({ data: { name, startDate: toDate(startDate), endDate: toDate(endDate) } }),
    );
  } catch (error) {
    translate(error);
  }
}

export async function updateAcademicYear(ctx: Ctx, id: string, input: z.input<typeof yearInput>) {
  requireManage(ctx);
  const parsed = yearInput.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(id).success) throw new AcademicError("INVALID_INPUT");
  const { name, startDate, endDate } = parsed.data;
  if (startDate > endDate) throw new AcademicError("INVALID_DATES");
  try {
    const { count } = await forSchool(ctx.school.id, (db) =>
      db.academicYear.updateMany({
        where: { id },
        data: { name, startDate: toDate(startDate), endDate: toDate(endDate) },
      }),
    );
    if (count === 0) throw new AcademicError("NOT_FOUND");
  } catch (error) {
    if (error instanceof AcademicError) throw error;
    translate(error);
  }
}

// Deletes a year and its terms. Refused once anything else (enrollments,
// sections, fees...) refers to the year.
export async function deleteAcademicYear(ctx: Ctx, id: string) {
  requireManage(ctx);
  if (!z.uuid().safeParse(id).success) throw new AcademicError("INVALID_INPUT");
  try {
    const { count } = await forSchool(ctx.school.id, (db) => db.academicYear.deleteMany({ where: { id } }));
    if (count === 0) throw new AcademicError("NOT_FOUND");
  } catch (error) {
    if (error instanceof AcademicError) throw error;
    translate(error);
  }
}

export async function createTerm(ctx: Ctx, input: z.input<typeof termInput>) {
  requireManage(ctx);
  const parsed = termInput.safeParse(input);
  if (!parsed.success) throw new AcademicError("INVALID_INPUT");
  const { academicYearId, nameSo, nameEn, startDate, endDate } = parsed.data;
  if (startDate > endDate) throw new AcademicError("INVALID_DATES");
  try {
    return await forSchool(ctx.school.id, async (db) => {
      // RLS hides other Schools' years, so this also refuses a foreign year id.
      if (!(await db.academicYear.findUnique({ where: { id: academicYearId } }))) {
        throw new AcademicError("NOT_FOUND");
      }
      return db.term.create({
        data: { academicYearId, nameSo, nameEn, startDate: toDate(startDate), endDate: toDate(endDate) },
      });
    });
  } catch (error) {
    if (error instanceof AcademicError) throw error;
    translate(error);
  }
}

export async function deleteTerm(ctx: Ctx, id: string) {
  requireManage(ctx);
  if (!z.uuid().safeParse(id).success) throw new AcademicError("INVALID_INPUT");
  try {
    const { count } = await forSchool(ctx.school.id, (db) => db.term.deleteMany({ where: { id } }));
    if (count === 0) throw new AcademicError("NOT_FOUND");
  } catch (error) {
    if (error instanceof AcademicError) throw error;
    translate(error);
  }
}
