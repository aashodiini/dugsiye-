import "server-only";
import { z } from "zod";
import { forSchool } from "@/server/database/school";
import { AcademicError, requireManage, translateDbError, type AcademicCtx as Ctx } from "./common";

// Class levels, subjects, and which subjects each class level takes
// (CONTEXT.md). Names are unique per School in each language; the database
// enforces that, and composite foreign keys keep every link inside the School.

const bilingual = {
  nameSo: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
};
const classLevelInput = z.object(bilingual);
const subjectInput = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{0,19}$/),
  ...bilingual,
});
const id = z.uuid();

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AcademicError("INVALID_INPUT");
  return result.data;
}

export async function listClassLevels(ctx: Ctx) {
  return forSchool(ctx.school.id, (db) =>
    db.classLevel.findMany({
      orderBy: { levelOrder: "asc" },
      include: { subjects: { select: { subjectId: true } } },
    }),
  );
}

export async function listSubjects(ctx: Ctx) {
  return forSchool(ctx.school.id, (db) => db.subject.findMany({ orderBy: { code: "asc" } }));
}

// New class levels go after the current last one.
export async function createClassLevel(ctx: Ctx, input: z.input<typeof classLevelInput>) {
  requireManage(ctx);
  const data = parse(classLevelInput, input);
  try {
    return await forSchool(ctx.school.id, async (db) => {
      const last = await db.classLevel.aggregate({ _max: { levelOrder: true } });
      return db.classLevel.create({ data: { ...data, levelOrder: (last._max.levelOrder ?? 0) + 1 } });
    });
  } catch (error) {
    translateDbError(error);
  }
}

// Swaps a class level with its neighbour above or below, in one transaction.
// The temporary negative order avoids a momentary duplicate.
export async function moveClassLevel(ctx: Ctx, classLevelId: string, direction: "up" | "down") {
  requireManage(ctx);
  parse(id, classLevelId);
  try {
    await forSchool(ctx.school.id, async (db) => {
      const level = await db.classLevel.findUnique({ where: { id: classLevelId } });
      if (!level) throw new AcademicError("NOT_FOUND");
      const neighbour = await db.classLevel.findFirst({
        where: { levelOrder: direction === "up" ? { lt: level.levelOrder } : { gt: level.levelOrder } },
        orderBy: { levelOrder: direction === "up" ? "desc" : "asc" },
      });
      if (!neighbour) return; // already first or last
      await db.classLevel.update({ where: { id: level.id }, data: { levelOrder: -level.levelOrder } });
      await db.classLevel.update({ where: { id: neighbour.id }, data: { levelOrder: level.levelOrder } });
      await db.classLevel.update({ where: { id: level.id }, data: { levelOrder: neighbour.levelOrder } });
    });
  } catch (error) {
    translateDbError(error);
  }
}

export async function deleteClassLevel(ctx: Ctx, classLevelId: string) {
  requireManage(ctx);
  parse(id, classLevelId);
  try {
    const { count } = await forSchool(ctx.school.id, (db) => db.classLevel.deleteMany({ where: { id: classLevelId } }));
    if (count === 0) throw new AcademicError("NOT_FOUND");
  } catch (error) {
    translateDbError(error);
  }
}

export async function createSubject(ctx: Ctx, input: z.input<typeof subjectInput>) {
  requireManage(ctx);
  const data = parse(subjectInput, input);
  try {
    return await forSchool(ctx.school.id, (db) => db.subject.create({ data }));
  } catch (error) {
    translateDbError(error);
  }
}

// Refused while any class level still takes the subject.
export async function deleteSubject(ctx: Ctx, subjectId: string) {
  requireManage(ctx);
  parse(id, subjectId);
  try {
    const { count } = await forSchool(ctx.school.id, (db) => db.subject.deleteMany({ where: { id: subjectId } }));
    if (count === 0) throw new AcademicError("NOT_FOUND");
  } catch (error) {
    translateDbError(error);
  }
}

// Replaces the set of subjects a class level takes.
export async function setClassLevelSubjects(ctx: Ctx, classLevelId: string, subjectIds: string[]) {
  requireManage(ctx);
  parse(id, classLevelId);
  const unique = [...new Set(parse(z.array(id), subjectIds))];
  try {
    await forSchool(ctx.school.id, async (db) => {
      if (!(await db.classLevel.findUnique({ where: { id: classLevelId } }))) throw new AcademicError("NOT_FOUND");
      // RLS hides other Schools' subjects, so a foreign id is simply not found.
      if ((await db.subject.count({ where: { id: { in: unique } } })) !== unique.length) {
        throw new AcademicError("NOT_FOUND");
      }
      await db.classLevelSubject.deleteMany({ where: { classLevelId, subjectId: { notIn: unique } } });
      await db.classLevelSubject.createMany({
        data: unique.map((subjectId) => ({ classLevelId, subjectId })),
        skipDuplicates: true,
      });
    });
  } catch (error) {
    translateDbError(error);
  }
}
