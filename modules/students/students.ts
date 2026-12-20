import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { isAdmitting } from "@/modules/academics/enrollment-periods";
import { normalizePhone } from "@/server/auth/identity";
import { forSchool, type SchoolDb } from "@/server/database/school";
import { inBranchScope } from "@/server/tenant/school-context";
import {
  lockStudent,
  parse,
  requirePermission,
  StudentError,
  today,
  toDate,
  translateUnique,
  uuid,
  visibleStudents,
  type StudentCtx as Ctx,
} from "./common";
import { placeInSection } from "./enrollment";
import { matchGuardians, parseGuardian, resolveGuardian, type GuardianInput, type GuardianMatch } from "./guardians";

// Students (CONTEXT.md: Student name, Admission number, Registration).

export const PAGE_SIZE = 25;
const EARLIEST_BIRTH = "1950-01-01";

const namePart = z.string().trim().min(1).max(60).transform((s) => s.replace(/\s+/g, " "));
const optional = (max: number) =>
  z.string().trim().max(max).transform((s) => s.replace(/\s+/g, " ") || null).nullish().transform((s) => s ?? null);

const details = {
  givenName: namePart,
  fatherName: namePart,
  grandfatherName: namePart,
  greatGrandfatherName: optional(60),
  motherFullName: optional(200),
  gender: z.enum(["MALE", "FEMALE"]),
  dateOfBirth: z.iso.date(),
};
const admissionNumber = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9/-]{0,29}$/);

const registerInput = z.object({
  ...details,
  branchId: uuid,
  sectionId: uuid.nullable(),
  admissionNumber: z.string().trim(), // empty: give the next one automatically
  confirmDuplicate: z.boolean().default(false),
});
const updateInput = z.object({ ...details, admissionNumber });

export function studentName(s: {
  givenName: string;
  fatherName: string;
  grandfatherName: string;
  greatGrandfatherName?: string | null;
}) {
  return [s.givenName, s.fatherName, s.grandfatherName, s.greatGrandfatherName].filter(Boolean).join(" ");
}

function birthDate(ctx: Ctx, iso: string): Date {
  const date = toDate(iso);
  if (date > today(ctx) || date < toDate(EARLIEST_BIRTH)) throw new StudentError("INVALID_BIRTH_DATE");
  return date;
}

// The lowest number after the last one given out that no student already has
// (some may have been typed in from older records): 0001, 0002, …
async function nextFreeNumber(db: SchoolDb, lastNumber: number): Promise<{ number: number; text: string }> {
  const [row] = await db.$queryRaw<{ number: number; text: string }[]>`
    SELECT c.number, c.text FROM (
      SELECT n AS number, lpad(n::text, greatest(4, length(n::text)), '0') AS text
      FROM generate_series(${lastNumber}::int + 1, ${lastNumber}::int + 100000) AS n
    ) c
    WHERE NOT EXISTS (SELECT 1 FROM student s WHERE s.admission_number = c.text)
    ORDER BY c.number LIMIT 1`;
  if (!row) throw new StudentError("NO_FREE_NUMBER");
  return row;
}

// What the next automatic number would be, to show on the form. It is only
// given out for certain when the student is saved.
export async function suggestAdmissionNumber(ctx: Ctx): Promise<string> {
  requirePermission(ctx, "student.create");
  return forSchool(ctx.school.id, async (db) => {
    const counter = await db.admissionCounter.findUnique({ where: { schoolId: ctx.school.id } });
    return (await nextFreeNumber(db, counter?.lastNumber ?? 0)).text;
  });
}

async function takeAdmissionNumber(db: SchoolDb, ctx: Ctx): Promise<string> {
  // The upsert locks the School's counter until this registration is saved,
  // so the next Registrar waits and gets the number after this one.
  const [counter] = await db.$queryRaw<{ last_number: number }[]>`
    INSERT INTO admission_counter (last_number) VALUES (0)
    ON CONFLICT (school_id) DO UPDATE SET last_number = admission_counter.last_number
    RETURNING last_number`;
  const next = await nextFreeNumber(db, counter.last_number);
  await db.admissionCounter.update({ where: { schoolId: ctx.school.id }, data: { lastNumber: next.number } });
  return next.text;
}

export type DuplicateStudent = {
  admissionNumber: string;
  name: string;
  motherFullName: string | null;
  dateOfBirth: string;
};
export type RegisterResult =
  | { status: "registered"; studentId: string; admissionNumber: string }
  | { status: "review"; duplicates: DuplicateStudent[]; guardianMatches: GuardianMatch[] };

// Registers a student with their guardian, and enrolls them if a section is
// given, all or nothing. Refused for everyone outside an enrollment period. If the same three names already exist, or the
// guardian's phone is already known, nothing is saved and the matches come
// back for the Registrar to decide.
export async function registerStudent(
  ctx: Ctx,
  input: z.input<typeof registerInput>,
  guardianRaw: GuardianInput,
): Promise<RegisterResult> {
  requirePermission(ctx, "student.create");
  const { branchId, sectionId, admissionNumber: typed, confirmDuplicate, dateOfBirth, ...names } = parse(
    registerInput,
    input,
  );
  const guardian = parseGuardian(guardianRaw);
  const birth = birthDate(ctx, dateOfBirth);
  const typedNumber = typed ? parse(admissionNumber, typed, "INVALID_NUMBER") : null;
  if (!inBranchScope(ctx, branchId)) throw new StudentError("FORBIDDEN");
  if (sectionId) requirePermission(ctx, "enrollment.manage");

  try {
    return await forSchool(ctx.school.id, async (db) => {
      if (!(await isAdmitting(db, ctx.school))) throw new StudentError("REGISTRATION_CLOSED");
      if (!(await db.branch.findUnique({ where: { id: branchId } }))) throw new StudentError("NOT_FOUND");

      const same = confirmDuplicate
        ? []
        : await db.student.findMany({
            where: {
              givenName: { equals: names.givenName, mode: "insensitive" },
              fatherName: { equals: names.fatherName, mode: "insensitive" },
              grandfatherName: { equals: names.grandfatherName, mode: "insensitive" },
            },
            orderBy: { admissionNumber: "asc" },
            take: 10,
          });
      const guardianMatches = await matchGuardians(db, guardian.phoneNumber);
      const undecided = guardian.choice ? [] : guardianMatches;
      if (same.length > 0 || undecided.length > 0) {
        return {
          status: "review",
          duplicates: same.map((s) => ({
            admissionNumber: s.admissionNumber,
            name: studentName(s),
            motherFullName: s.motherFullName,
            dateOfBirth: s.dateOfBirth.toISOString().slice(0, 10),
          })),
          guardianMatches: undecided,
        };
      }

      const student = await db.student.create({
        data: {
          ...names,
          dateOfBirth: birth,
          branchId,
          admissionNumber: typedNumber ?? (await takeAdmissionNumber(db, ctx)),
        },
      });
      const guardianId = await resolveGuardian(db, guardian, guardianMatches);
      await db.guardianStudent.create({
        data: {
          studentId: student.id,
          guardianId,
          relationship: guardian.relationship,
          isPrimaryContact: true,
          isFeePayer: true,
        },
      });
      if (sectionId) await placeInSection(db, ctx, student, sectionId);
      return { status: "registered", studentId: student.id, admissionNumber: student.admissionNumber };
    });
  } catch (error) {
    translateUnique(error, "NUMBER_TAKEN");
  }
}

export async function updateStudent(ctx: Ctx, studentId: string, input: z.input<typeof updateInput>) {
  requirePermission(ctx, "student.update");
  const { dateOfBirth, ...data } = parse(updateInput, input);
  const birth = birthDate(ctx, dateOfBirth);
  try {
    await forSchool(ctx.school.id, async (db) => {
      const student = await lockStudent(db, ctx, studentId);
      await db.student.update({ where: { id: student.id }, data: { ...data, dateOfBirth: birth } });
    });
  } catch (error) {
    translateUnique(error, "NUMBER_TAKEN");
  }
}

const listInput = z.object({
  search: z.string().trim().max(200).catch(""),
  branchId: uuid.optional().catch(undefined),
  status: z.enum(["ACTIVE", "WITHDRAWN", "GRADUATED"]).catch("ACTIVE"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

// One page of the students the caller may see. Every word searched must match
// a name part or the admission number; a whole phone number finds a guardian's
// children.
export async function listStudents(
  ctx: Ctx,
  input: { search?: string; branchId?: string; status?: string; page?: string | number },
) {
  requirePermission(ctx, "student.read");
  const { search, branchId, status, page } = listInput.parse({ search: "", ...input });
  const now = today(ctx);

  const words = search.split(/\s+/).filter(Boolean).slice(0, 6);
  const byWords: Prisma.StudentWhereInput[] = words.map((word) => ({
    OR: (["givenName", "fatherName", "grandfatherName", "greatGrandfatherName", "admissionNumber"] as const).map(
      (field) => ({ [field]: { contains: word, mode: "insensitive" } }),
    ),
  }));
  const phoneNumber = normalizePhone(search);
  const where: Prisma.StudentWhereInput = {
    AND: [
      visibleStudents(ctx),
      { status },
      branchId ? { branchId } : {},
      phoneNumber
        ? { OR: [{ AND: byWords }, { guardians: { some: { guardian: { phoneNumber } } } }] }
        : { AND: byWords },
    ],
  };

  return forSchool(ctx.school.id, async (db) => {
    const total = await db.student.count({ where });
    const students = await db.student.findMany({
      where,
      orderBy: [{ givenName: "asc" }, { fatherName: "asc" }, { grandfatherName: "asc" }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        branch: true,
        enrollments: {
          where: { status: "ACTIVE", section: { academicYear: { endDate: { gte: now } } } },
          orderBy: { startedOn: "asc" },
          take: 1,
          include: { section: { include: { classLevel: true } } },
        },
      },
    });
    return { students, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
  });
}

export async function getStudent(ctx: Ctx, studentId: string) {
  requirePermission(ctx, "student.read");
  if (!uuid.safeParse(studentId).success) return null;
  return forSchool(ctx.school.id, (db) =>
    db.student.findFirst({
      where: { AND: [{ id: studentId }, visibleStudents(ctx)] },
      include: {
        branch: true,
        guardians: { orderBy: { createdAt: "asc" }, include: { guardian: true } },
        enrollments: {
          orderBy: [{ startedOn: "desc" }, { createdAt: "desc" }],
          include: { section: { include: { classLevel: true, branch: true, academicYear: true } } },
        },
      },
    }),
  );
}
