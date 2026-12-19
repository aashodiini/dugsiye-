import "server-only";
import { sectionName } from "@/modules/academics/sections";
import { enrollableSections } from "@/modules/students/enrollment";
import { forSchool } from "@/server/database/school";
import { inBranchScope, type SchoolContext } from "@/server/tenant/school-context";

// The Branches and sections a member of staff can choose from in student
// forms, named in their language.

export async function branchOptions(ctx: SchoolContext) {
  const branches = await forSchool(ctx.school.id, (db) => db.branch.findMany({ orderBy: { code: "asc" } }));
  return branches
    .filter((b) => inBranchScope(ctx, b.id))
    .map((b) => ({ id: b.id, name: ctx.identity.preferredLocale === "so" ? b.nameSo : b.nameEn }));
}

export async function sectionOptions(ctx: SchoolContext) {
  const sections = await enrollableSections(ctx);
  return sections.map((s) => ({
    id: s.id,
    branchId: s.branchId,
    name: `${sectionName(s.classLevel, s.letter, ctx.identity.preferredLocale)} (${s.academicYear.name})`,
  }));
}
