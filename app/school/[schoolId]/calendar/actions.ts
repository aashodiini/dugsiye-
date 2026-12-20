"use server";

import { refresh } from "next/cache";
import { createClosure, deleteClosure, setWeeklyDaysOff } from "@/modules/academics/calendar";
import { AcademicError } from "@/modules/academics/common";
import { createEnrollmentPeriod, deleteEnrollmentPeriod } from "@/modules/academics/enrollment-periods";
import { requireSchool, type SchoolContext } from "@/server/tenant/school-context";

// Each action re-runs the full School guard with the permission it needs.

export type ActionState = { error?: string; ok?: number } | undefined;

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function run(schoolId: string, work: (ctx: SchoolContext) => Promise<unknown>): Promise<ActionState> {
  const ctx = await requireSchool(schoolId, "calendar.manage");
  try {
    await work(ctx);
  } catch (error) {
    if (error instanceof AcademicError) return { error: error.code };
    throw error;
  }
  refresh();
  return { ok: Date.now() };
}

export async function setDaysOffAction(schoolId: string, _prev: ActionState, form: FormData) {
  return run(schoolId, (ctx) => setWeeklyDaysOff(ctx, form.getAll("day").map(Number)));
}

export async function createClosureAction(schoolId: string, _prev: ActionState, form: FormData) {
  return run(schoolId, (ctx) =>
    createClosure(ctx, {
      branchId: text(form, "branchId") || null,
      nameSo: text(form, "nameSo"),
      nameEn: text(form, "nameEn"),
      startDate: text(form, "startDate"),
      endDate: text(form, "endDate"),
    }),
  );
}

export async function deleteClosureAction(schoolId: string, closureId: string) {
  return run(schoolId, (ctx) => deleteClosure(ctx, closureId));
}

export async function createPeriodAction(schoolId: string, _prev: ActionState, form: FormData) {
  return run(schoolId, (ctx) =>
    createEnrollmentPeriod(ctx, { startDate: text(form, "startDate"), endDate: text(form, "endDate") }),
  );
}

export async function deletePeriodAction(schoolId: string, periodId: string) {
  return run(schoolId, (ctx) => deleteEnrollmentPeriod(ctx, periodId));
}
