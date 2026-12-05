"use server";

import { refresh } from "next/cache";
import { assignTeacher } from "@/modules/academics/assignments";
import { AcademicError } from "@/modules/academics/common";
import { requireSchool } from "@/server/tenant/school-context";

export type ActionState = { error?: string; ok?: number } | undefined;

export async function assignTeacherAction(
  schoolId: string,
  sectionId: string,
  subjectId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireSchool(schoolId, "teacher.assign");
  const membershipId = String(form.get("membershipId") ?? "") || null;
  try {
    await assignTeacher(ctx, { sectionId, subjectId, membershipId });
  } catch (error) {
    if (error instanceof AcademicError) return { error: error.code };
    throw error;
  }
  refresh();
  return { ok: Date.now() };
}
