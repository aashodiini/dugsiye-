import "server-only";
import { z } from "zod";
import { forSchool } from "@/server/database/school";
import { listSchoolMembers } from "@/server/platform/staff-directory";
import { inBranchScope, type SchoolContext } from "@/server/tenant/school-context";
import { AcademicError, translateDbError } from "./common";

// Teacher assignments (CONTEXT.md): who teaches which subject to which
// section. The database refuses non-teachers, subjects the section's class
// level doesn't take, and anything from another School; this service also
// checks the teacher is active and works at the section's Branch.

type Ctx = Pick<SchoolContext, "school" | "can" | "branchIds" | "membershipId">;
const uuid = z.uuid();

// Every section of the year the viewer can see, with the subjects its class
// level takes, who teaches each, and which teachers could (active TEACHER
// memberships working at that section's Branch).
export async function teachingOverview(ctx: Ctx, academicYearId: string) {
  if (!ctx.can("academic.read")) throw new AcademicError("FORBIDDEN");
  if (!uuid.safeParse(academicYearId).success) return [];

  const { sections, memberships } = await forSchool(ctx.school.id, async (db) => {
    const sections = await db.section.findMany({
      where: { academicYearId },
      orderBy: [{ branch: { code: "asc" } }, { classLevel: { levelOrder: "asc" } }, { letter: "asc" }],
      include: {
        branch: true,
        classLevel: { include: { subjects: { include: { subject: true }, orderBy: { subject: { code: "asc" } } } } },
        teacherAssignments: true,
      },
    });
    const memberships = await db.schoolMembership.findMany({
      where: { role: "TEACHER", status: "ACTIVE" },
      include: { branches: { select: { branchId: true } } },
    });
    return { sections, memberships };
  });

  const names = new Map((await listSchoolMembers(ctx.school.id)).map((m) => [m.membershipId, m.name]));
  return sections
    .filter((s) => inBranchScope(ctx, s.branchId))
    .map((section) => ({
      section,
      teachers: memberships
        .filter((m) => m.branches.length === 0 || m.branches.some((b) => b.branchId === section.branchId))
        .map((m) => ({ membershipId: m.id, name: names.get(m.id) ?? "?" }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      subjects: section.classLevel.subjects.map(({ subject }) => {
        const assignment = section.teacherAssignments.find((a) => a.subjectId === subject.id);
        return {
          subject,
          membershipId: assignment?.membershipId ?? null,
          teacherName: assignment ? (names.get(assignment.membershipId) ?? "?") : null,
        };
      }),
    }));
}

// A teacher's own classes for the year.
export async function myAssignments(ctx: Ctx, academicYearId: string) {
  if (!uuid.safeParse(academicYearId).success) return [];
  return forSchool(ctx.school.id, (db) =>
    db.teacherAssignment.findMany({
      where: { membershipId: ctx.membershipId, section: { academicYearId } },
      include: { section: { include: { branch: true, classLevel: true } }, classLevelSubject: { include: { subject: true } } },
      orderBy: [{ section: { classLevel: { levelOrder: "asc" } } }, { section: { letter: "asc" } }],
    }),
  );
}

const assignInput = z.object({ sectionId: uuid, subjectId: uuid, membershipId: uuid.nullable() });

// Sets (or, with membershipId null, clears) who teaches a subject to a section.
export async function assignTeacher(ctx: Ctx, input: z.input<typeof assignInput>) {
  if (!ctx.can("teacher.assign")) throw new AcademicError("FORBIDDEN");
  const parsed = assignInput.safeParse(input);
  if (!parsed.success) throw new AcademicError("INVALID_INPUT");
  const { sectionId, subjectId, membershipId } = parsed.data;

  try {
    await forSchool(ctx.school.id, async (db) => {
      const section = await db.section.findUnique({
        where: { id: sectionId },
        include: { classLevel: { include: { subjects: true } } },
      });
      if (!section) throw new AcademicError("NOT_FOUND");
      if (!inBranchScope(ctx, section.branchId)) throw new AcademicError("FORBIDDEN");
      if (!section.classLevel.subjects.some((s) => s.subjectId === subjectId)) throw new AcademicError("NOT_TAUGHT");

      if (membershipId === null) {
        await db.teacherAssignment.deleteMany({ where: { sectionId, subjectId } });
        return;
      }

      const membership = await db.schoolMembership.findUnique({
        where: { id: membershipId },
        include: { branches: { select: { branchId: true } } },
      });
      if (!membership) throw new AcademicError("NOT_FOUND");
      if (membership.role !== "TEACHER") throw new AcademicError("NOT_A_TEACHER");
      if (membership.status !== "ACTIVE") throw new AcademicError("NOT_ACTIVE");
      if (membership.branches.length > 0 && !membership.branches.some((b) => b.branchId === section.branchId)) {
        throw new AcademicError("WRONG_BRANCH");
      }

      await db.teacherAssignment.upsert({
        where: { sectionId_subjectId: { sectionId, subjectId } },
        create: { membershipId, sectionId, classLevelId: section.classLevelId, subjectId },
        update: { membershipId },
      });
    });
  } catch (error) {
    translateDbError(error);
  }
}
