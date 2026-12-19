import "server-only";
import { z } from "zod";
import { LOCALES } from "@/i18n/locales";
import { normalizePhone } from "@/server/auth/identity";
import { forSchool, type SchoolDb } from "@/server/database/school";
import { lockStudent, parse, requirePermission, StudentError, uuid, type StudentCtx as Ctx } from "./common";

// Guardians and their links to students (CONTEXT.md: Guardian, Guardian link,
// Guardian match). Every student keeps exactly one primary contact and one fee
// payer. A phone number already in use is never linked without a person's say.

export const RELATIONSHIPS = ["FATHER", "MOTHER", "GRANDPARENT", "UNCLE", "AUNT", "SIBLING", "OTHER"] as const;

export const guardianInput = z.object({
  fullName: z.string().trim().min(1).max(200),
  phoneNumber: z.string(),
  relationship: z.enum(RELATIONSHIPS),
  preferredLocale: z.enum(LOCALES),
  // After a match: an existing guardian's id to link, or "new" for a
  // different person who shares the phone.
  choice: z.union([z.literal("new"), z.uuid()]).optional(),
});
export type GuardianInput = z.input<typeof guardianInput>;

export type GuardianMatch = { id: string; fullName: string; children: string[] };

type Parsed = z.output<typeof guardianInput>;

export function parseGuardian(input: unknown): Parsed {
  const data = parse(guardianInput, input);
  const phoneNumber = normalizePhone(data.phoneNumber);
  if (!phoneNumber) throw new StudentError("INVALID_PHONE");
  return { ...data, phoneNumber };
}

export async function matchGuardians(db: SchoolDb, phoneNumber: string): Promise<GuardianMatch[]> {
  const found = await db.guardian.findMany({
    where: { phoneNumber },
    orderBy: { createdAt: "asc" },
    include: { students: { include: { student: true } } },
  });
  return found.map((g) => ({
    id: g.id,
    fullName: g.fullName,
    children: g.students.map(({ student: s }) => [s.givenName, s.fatherName, s.grandfatherName].join(" ")),
  }));
}

// Returns the guardian's id: the matched one that was chosen, or a new one.
// Call only once any match has been answered (guardian.choice).
export async function resolveGuardian(db: SchoolDb, guardian: Parsed, matches: GuardianMatch[]): Promise<string> {
  if (guardian.choice && guardian.choice !== "new") {
    // Only a guardian with this phone can be chosen, not any id sent by a browser.
    if (!matches.some((m) => m.id === guardian.choice)) throw new StudentError("NOT_FOUND");
    return guardian.choice;
  }
  const created = await db.guardian.create({
    data: {
      fullName: guardian.fullName,
      phoneNumber: guardian.phoneNumber,
      preferredLocale: guardian.preferredLocale,
    },
  });
  return created.id;
}

export type AddGuardianResult = { status: "added" } | { status: "review"; guardianMatches: GuardianMatch[] };

export async function addGuardian(ctx: Ctx, studentId: string, input: GuardianInput): Promise<AddGuardianResult> {
  requirePermission(ctx, "student.update");
  const guardian = parseGuardian(input);
  return forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    const guardianMatches = await matchGuardians(db, guardian.phoneNumber);
    if (guardianMatches.length > 0 && !guardian.choice) return { status: "review", guardianMatches };
    const guardianId = await resolveGuardian(db, guardian, guardianMatches);
    const link = { studentId_guardianId: { studentId: student.id, guardianId } };
    if (await db.guardianStudent.findUnique({ where: link })) throw new StudentError("ALREADY_LINKED");
    await db.guardianStudent.create({
      data: { studentId: student.id, guardianId, relationship: guardian.relationship },
    });
    return { status: "added" };
  });
}

export type GuardianDuty = "primaryContact" | "feePayer";

// Moves the duty from whoever has it to this guardian, in one step.
export async function setGuardianDuty(ctx: Ctx, studentId: string, guardianId: string, duty: GuardianDuty) {
  requirePermission(ctx, "student.update");
  parse(uuid, guardianId);
  const field = duty === "primaryContact" ? "isPrimaryContact" : "isFeePayer";
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    const where = { studentId_guardianId: { studentId: student.id, guardianId } };
    if (!(await db.guardianStudent.findUnique({ where }))) throw new StudentError("NOT_FOUND");
    await db.guardianStudent.updateMany({ where: { studentId: student.id, [field]: true }, data: { [field]: false } });
    await db.guardianStudent.update({ where, data: { [field]: true } });
  });
}

// Unlinks a guardian from one student. Whoever is the primary contact or fee
// payer must hand that over first, so a student is never left without one.
export async function removeGuardian(ctx: Ctx, studentId: string, guardianId: string) {
  requirePermission(ctx, "student.update");
  parse(uuid, guardianId);
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    const where = { studentId_guardianId: { studentId: student.id, guardianId } };
    const link = await db.guardianStudent.findUnique({ where });
    if (!link) throw new StudentError("NOT_FOUND");
    if (link.isPrimaryContact || link.isFeePayer) throw new StudentError("GUARDIAN_HAS_DUTY");
    await db.guardianStudent.delete({ where });
  });
}

const detailsInput = guardianInput.pick({ fullName: true, phoneNumber: true, preferredLocale: true });

// Changes the guardian themselves, so every child they are linked to sees it.
// The caller must be able to see at least this student.
export async function updateGuardian(
  ctx: Ctx,
  studentId: string,
  guardianId: string,
  input: z.input<typeof detailsInput>,
) {
  requirePermission(ctx, "student.update");
  parse(uuid, guardianId);
  const data = parse(detailsInput, input);
  const phoneNumber = normalizePhone(data.phoneNumber);
  if (!phoneNumber) throw new StudentError("INVALID_PHONE");
  await forSchool(ctx.school.id, async (db) => {
    const student = await lockStudent(db, ctx, studentId);
    const link = await db.guardianStudent.findUnique({
      where: { studentId_guardianId: { studentId: student.id, guardianId } },
    });
    if (!link) throw new StudentError("NOT_FOUND");
    await db.guardian.update({ where: { id: guardianId }, data: { ...data, phoneNumber } });
  });
}
