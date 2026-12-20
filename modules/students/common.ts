import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { todayIn } from "@/modules/academics/years";
import type { Permission } from "@/modules/authorization/permissions";
import { dbErrorCode } from "@/server/database/errors";
import type { SchoolDb } from "@/server/database/school";
import type { SchoolContext } from "@/server/tenant/school-context";

// Shared by the student services: errors, permission checks, and which
// students a member of staff may see at all.

export class StudentError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

export type StudentCtx = Pick<SchoolContext, "school" | "can" | "branchIds" | "membershipId" | "role">;

export const uuid = z.uuid();
export const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const today = (ctx: StudentCtx) => toDate(todayIn(ctx.school.timezone));

export function requirePermission(ctx: StudentCtx, permission: Permission) {
  if (!ctx.can(permission)) throw new StudentError("FORBIDDEN");
}

export function parse<T>(schema: z.ZodType<T>, input: unknown, code = "INVALID_INPUT"): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new StudentError(code);
  return result.data;
}

// Teachers see the students in sections they teach; everyone else sees the
// students at the Branches in their scope. Every query on students uses this.
export function visibleStudents(ctx: StudentCtx): Prisma.StudentWhereInput {
  if (ctx.role === "TEACHER") {
    return {
      enrollments: {
        some: { status: "ACTIVE", section: { teacherAssignments: { some: { membershipId: ctx.membershipId } } } },
      },
    };
  }
  return ctx.branchIds.length === 0 ? {} : { branchId: { in: ctx.branchIds } };
}

// Loads a student the caller may see and locks the row, so that two people
// changing the same student at once take turns. NO KEY, because issuing a
// Branch's invoices only refers to the student: a full lock would deadlock.
export async function lockStudent(db: SchoolDb, ctx: StudentCtx, studentId: string) {
  parse(uuid, studentId);
  await db.$queryRaw`SELECT id FROM student WHERE id = ${studentId}::uuid FOR NO KEY UPDATE`;
  const student = await db.student.findFirst({ where: { AND: [{ id: studentId }, visibleStudents(ctx)] } });
  if (!student) throw new StudentError("NOT_FOUND");
  return student;
}

// Turns a uniqueness violation into the given code; anything unexpected is a
// bug and propagates unchanged.
export function translateUnique(error: unknown, code: string): never {
  if (!(error instanceof StudentError) && dbErrorCode(error) === "23505") throw new StudentError(code);
  throw error;
}
