"use server";

import { refresh } from "next/cache";
import { AcademicError } from "@/modules/academics/common";
import {
  createClassLevel,
  createSubject,
  deleteClassLevel,
  deleteSubject,
  moveClassLevel,
  setClassLevelSubjects,
} from "@/modules/academics/structure";
import { requireSchool, type SchoolContext } from "@/server/tenant/school-context";

// Each action re-runs the full School guard with the permission it needs.

export type ActionState = { error?: string; ok?: number } | undefined;

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function run(schoolId: string, work: (ctx: SchoolContext) => Promise<unknown>): Promise<ActionState> {
  const ctx = await requireSchool(schoolId, "academic.manage");
  try {
    await work(ctx);
  } catch (error) {
    if (error instanceof AcademicError) return { error: error.code };
    throw error;
  }
  refresh();
  return { ok: Date.now() };
}

export async function createClassLevelAction(schoolId: string, _prev: ActionState, form: FormData) {
  return run(schoolId, (ctx) => createClassLevel(ctx, { nameSo: text(form, "nameSo"), nameEn: text(form, "nameEn") }));
}

export async function moveClassLevelAction(schoolId: string, classLevelId: string, direction: "up" | "down") {
  return run(schoolId, (ctx) => moveClassLevel(ctx, classLevelId, direction));
}

export async function deleteClassLevelAction(schoolId: string, classLevelId: string) {
  return run(schoolId, (ctx) => deleteClassLevel(ctx, classLevelId));
}

export async function createSubjectAction(schoolId: string, _prev: ActionState, form: FormData) {
  return run(schoolId, (ctx) =>
    createSubject(ctx, { code: text(form, "code"), nameSo: text(form, "nameSo"), nameEn: text(form, "nameEn") }),
  );
}

export async function deleteSubjectAction(schoolId: string, subjectId: string) {
  return run(schoolId, (ctx) => deleteSubject(ctx, subjectId));
}

export async function setClassLevelSubjectsAction(
  schoolId: string,
  classLevelId: string,
  _prev: ActionState,
  form: FormData,
) {
  return run(schoolId, (ctx) =>
    setClassLevelSubjects(ctx, classLevelId, form.getAll("subjectId").map(String)),
  );
}
