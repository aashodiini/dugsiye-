"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { Permission } from "@/modules/authorization/permissions";
import { StudentError } from "@/modules/students/common";
import { enrollStudent, readmitStudent, transferStudent, withdrawStudent } from "@/modules/students/enrollment";
import {
  addGuardian,
  removeGuardian,
  setGuardianDuty,
  updateGuardian,
  type GuardianDuty,
  type GuardianInput,
  type GuardianMatch,
} from "@/modules/students/guardians";
import { registerStudent, updateStudent, type DuplicateStudent } from "@/modules/students/students";
import { requireSchool, type SchoolContext } from "@/server/tenant/school-context";

// Each action re-runs the full School guard with the permission it needs.

export type ActionState = {
  error?: string;
  ok?: number;
  review?: { duplicates: DuplicateStudent[]; guardianMatches: GuardianMatch[] };
};

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function run(
  schoolId: string,
  permission: Permission,
  work: (ctx: SchoolContext) => Promise<ActionState | void>,
): Promise<ActionState> {
  const ctx = await requireSchool(schoolId, permission);
  let result: ActionState | void;
  try {
    result = await work(ctx);
  } catch (error) {
    if (error instanceof StudentError) return { error: error.code };
    throw error;
  }
  if (result) return result;
  refresh();
  return { ok: Date.now() };
}

const details = (form: FormData) => ({
  givenName: text(form, "givenName"),
  fatherName: text(form, "fatherName"),
  grandfatherName: text(form, "grandfatherName"),
  greatGrandfatherName: text(form, "greatGrandfatherName"),
  motherFullName: text(form, "motherFullName"),
  gender: text(form, "gender") as "MALE",
  dateOfBirth: text(form, "dateOfBirth"),
  admissionNumber: text(form, "admissionNumber"),
});

const guardian = (form: FormData): GuardianInput => ({
  fullName: text(form, "guardianName"),
  phoneNumber: text(form, "guardianPhone"),
  relationship: text(form, "relationship") as "FATHER",
  preferredLocale: text(form, "guardianLocale") as "so",
  choice: text(form, "guardianChoice") || undefined,
});

export async function registerStudentAction(schoolId: string, form: FormData): Promise<ActionState> {
  let studentId = "";
  const state = await run(schoolId, "student.create", async (ctx) => {
    const result = await registerStudent(
      ctx,
      {
        ...details(form),
        branchId: text(form, "branchId"),
        sectionId: text(form, "sectionId") || null,
        confirmDuplicate: form.get("confirmDuplicate") === "on",
      },
      guardian(form),
    );
    if (result.status === "review") return { review: result };
    studentId = result.studentId;
  });
  if (studentId) redirect(`/school/${schoolId}/students/${studentId}`);
  return state;
}

export async function updateStudentAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "student.update", (ctx) => updateStudent(ctx, studentId, details(form)));
}

export async function addGuardianAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "student.update", async (ctx) => {
    const result = await addGuardian(ctx, studentId, guardian(form));
    if (result.status === "review") return { review: { duplicates: [], guardianMatches: result.guardianMatches } };
  });
}

export async function updateGuardianAction(schoolId: string, studentId: string, guardianId: string, form: FormData) {
  const { fullName, phoneNumber, preferredLocale } = guardian(form);
  return run(schoolId, "student.update", (ctx) =>
    updateGuardian(ctx, studentId, guardianId, { fullName, phoneNumber, preferredLocale }),
  );
}

export async function setGuardianDutyAction(
  schoolId: string,
  studentId: string,
  guardianId: string,
  duty: GuardianDuty,
) {
  return run(schoolId, "student.update", (ctx) => setGuardianDuty(ctx, studentId, guardianId, duty));
}

export async function removeGuardianAction(schoolId: string, studentId: string, guardianId: string) {
  return run(schoolId, "student.update", (ctx) => removeGuardian(ctx, studentId, guardianId));
}

export async function enrollAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "enrollment.manage", (ctx) => enrollStudent(ctx, studentId, text(form, "sectionId")));
}

export async function transferAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "student.transfer", (ctx) =>
    transferStudent(ctx, studentId, {
      branchId: text(form, "branchId"),
      sectionId: text(form, "sectionId") || null,
    }),
  );
}

export async function withdrawAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "student.update", (ctx) => withdrawStudent(ctx, studentId, text(form, "reason")));
}

export async function readmitAction(schoolId: string, studentId: string) {
  return run(schoolId, "student.update", (ctx) => readmitStudent(ctx, studentId));
}
