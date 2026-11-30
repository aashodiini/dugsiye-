"use server";

import { refresh } from "next/cache";
import { AcademicError } from "@/modules/academics/common";
import { addSection, deleteSection } from "@/modules/academics/sections";
import { requireSchool } from "@/server/tenant/school-context";

export type ActionState = { error?: string } | undefined;

async function run(schoolId: string, work: (ctx: Awaited<ReturnType<typeof requireSchool>>) => Promise<unknown>) {
  const ctx = await requireSchool(schoolId, "academic.manage");
  try {
    await work(ctx);
  } catch (error) {
    if (error instanceof AcademicError) return { error: error.code };
    throw error;
  }
  refresh();
  return {};
}

export async function addSectionAction(
  schoolId: string,
  input: { branchId: string; academicYearId: string; classLevelId: string },
): Promise<ActionState> {
  return run(schoolId, (ctx) => addSection(ctx, input));
}

export async function deleteSectionAction(schoolId: string, sectionId: string): Promise<ActionState> {
  return run(schoolId, (ctx) => deleteSection(ctx, sectionId));
}
