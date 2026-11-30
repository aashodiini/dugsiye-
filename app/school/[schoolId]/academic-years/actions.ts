"use server";

import { refresh } from "next/cache";
import { AcademicError, createAcademicYear, createTerm, deleteAcademicYear, deleteTerm } from "@/modules/academics/years";
import { requireSchool } from "@/server/tenant/school-context";

// Each action re-runs the full School guard with the permission it needs.

export type ActionState = { error?: string; ok?: number } | undefined;

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function run(schoolId: string, work: (ctx: Awaited<ReturnType<typeof requireSchool>>) => Promise<unknown>) {
  const ctx = await requireSchool(schoolId, "academic.manage");
  try {
    await work(ctx);
  } catch (error) {
    if (error instanceof AcademicError) return { error: error.code };
    throw error;
  }
  refresh();
  return { ok: Date.now() }; // a new value each time, so the form can reset itself
}

export async function createYearAction(schoolId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return run(schoolId, (ctx) =>
    createAcademicYear(ctx, { name: text(form, "name"), startDate: text(form, "startDate"), endDate: text(form, "endDate") }),
  );
}

export async function createTermAction(
  schoolId: string,
  academicYearId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return run(schoolId, (ctx) =>
    createTerm(ctx, {
      academicYearId,
      nameSo: text(form, "nameSo"),
      nameEn: text(form, "nameEn"),
      startDate: text(form, "startDate"),
      endDate: text(form, "endDate"),
    }),
  );
}

export async function deleteYearAction(schoolId: string, yearId: string): Promise<ActionState> {
  return run(schoolId, (ctx) => deleteAcademicYear(ctx, yearId));
}

export async function deleteTermAction(schoolId: string, termId: string): Promise<ActionState> {
  return run(schoolId, (ctx) => deleteTerm(ctx, termId));
}
