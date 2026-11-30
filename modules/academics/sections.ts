import "server-only";
import { z } from "zod";
import { forSchool } from "@/server/database/school";
import { dbErrorCode } from "@/server/database/errors";
import { inBranchScope, type SchoolContext } from "@/server/tenant/school-context";
import { AcademicError, requireManage, translateDbError } from "./common";

// Sections (CONTEXT.md): a lettered group of one class level at one Branch for
// one academic year. Staff limited to some Branches only see those Branches'
// sections.

type Ctx = Pick<SchoolContext, "school" | "can" | "branchIds">;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const uuid = z.uuid();
const sectionInput = z.object({ branchId: uuid, academicYearId: uuid, classLevelId: uuid });

// "Fasalka 2-A" / "Grade 2-A".
export function sectionName(level: { nameSo: string; nameEn: string }, letter: string, locale: "so" | "en") {
  return `${locale === "so" ? level.nameSo : level.nameEn}-${letter}`;
}

export async function listSections(ctx: Ctx, academicYearId: string) {
  if (!uuid.safeParse(academicYearId).success) return [];
  const sections = await forSchool(ctx.school.id, (db) =>
    db.section.findMany({
      where: { academicYearId },
      orderBy: [{ classLevel: { levelOrder: "asc" } }, { letter: "asc" }],
      include: { classLevel: true, branch: true },
    }),
  );
  return sections.filter((s) => inBranchScope(ctx, s.branchId));
}

// Adds a section with the first free letter for that Branch, year, and class
// level. If two people add at once and pick the same letter, the database's
// uniqueness rule rejects one; that one tries the next letter.
export async function addSection(ctx: Ctx, input: z.input<typeof sectionInput>) {
  requireManage(ctx);
  const parsed = sectionInput.safeParse(input);
  if (!parsed.success) throw new AcademicError("INVALID_INPUT");
  const { branchId, academicYearId, classLevelId } = parsed.data;
  if (!inBranchScope(ctx, branchId)) throw new AcademicError("FORBIDDEN");

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await forSchool(ctx.school.id, async (db) => {
        // RLS hides other Schools' rows, so a foreign id is simply not found.
        // One after another: a transaction has one connection, and parallel
        // queries on it are unsupported (they stall under load).
        const branch = await db.branch.findUnique({ where: { id: branchId } });
        const year = await db.academicYear.findUnique({ where: { id: academicYearId } });
        const level = await db.classLevel.findUnique({ where: { id: classLevelId } });
        if (!branch || !year || !level) throw new AcademicError("NOT_FOUND");

        const taken = new Set(
          (await db.section.findMany({ where: { branchId, academicYearId, classLevelId }, select: { letter: true } })).map(
            (s) => s.letter,
          ),
        );
        const letter = LETTERS.find((l) => !taken.has(l));
        if (!letter) throw new AcademicError("NO_LETTERS_LEFT");
        return db.section.create({ data: { branchId, academicYearId, classLevelId, letter } });
      });
    } catch (error) {
      if (dbErrorCode(error) === "23505" && attempt < 2) continue;
      translateDbError(error);
    }
  }
  throw new AcademicError("UNKNOWN");
}

export async function deleteSection(ctx: Ctx, sectionId: string) {
  requireManage(ctx);
  if (!uuid.safeParse(sectionId).success) throw new AcademicError("INVALID_INPUT");
  try {
    await forSchool(ctx.school.id, async (db) => {
      const section = await db.section.findUnique({ where: { id: sectionId } });
      if (!section) throw new AcademicError("NOT_FOUND");
      if (!inBranchScope(ctx, section.branchId)) throw new AcademicError("FORBIDDEN");
      await db.section.delete({ where: { id: sectionId } });
    });
  } catch (error) {
    translateDbError(error);
  }
}
