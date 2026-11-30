import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AcademicError } from "@/modules/academics/common";
import {
  createClassLevel,
  createSubject,
  deleteClassLevel,
  deleteSubject,
  listClassLevels,
  listSubjects,
  moveClassLevel,
  setClassLevelSubjects,
} from "@/modules/academics/structure";
import { roleCan, type Permission } from "@/modules/authorization/permissions";
import { disconnectSchoolDb } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";

// CONTEXT.md: Class level, Subject, class level subjects.

const run = randomUUID().slice(0, 8);
type Ctx = Parameters<typeof createClassLevel>[0];
let admin: Ctx;
let otherAdmin: Ctx;
let registrar: Ctx;

const context = (schoolId: string, role: "SCHOOL_ADMIN" | "REGISTRAR"): Ctx => ({
  school: { id: schoolId, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
  can: (p: Permission) => roleCan(role, p),
});
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new AcademicError(code));
const order = async (ctx: Ctx) => (await listClassLevels(ctx)).map((l) => l.nameEn);

beforeAll(async () => {
  const db = platformDb();
  const creator = await db.user.create({ data: { id: `levels-${run}`, name: "C", email: `levels-${run}@example.com` } });
  const make = (tag: string) =>
    db.school.create({
      data: { name: `Levels ${tag} ${run}`, slug: `levels-${tag}-${run}`, schoolCode: `LV${tag}-${run}`, createdById: creator.id },
    });
  const [a, b] = await Promise.all([make("a"), make("b")]);
  admin = context(a.id, "SCHOOL_ADMIN");
  registrar = context(a.id, "REGISTRAR");
  otherAdmin = context(b.id, "SCHOOL_ADMIN");
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("class levels", () => {
  it("adds levels in order and moves them up and down", async () => {
    for (const [so, en] of [["Fasalka 1", "Grade 1"], ["Fasalka 2", "Grade 2"], ["Fasalka 3", "Grade 3"]]) {
      await createClassLevel(admin, { nameSo: so, nameEn: en });
    }
    expect(await order(admin)).toEqual(["Grade 1", "Grade 2", "Grade 3"]);

    const [, grade2] = await listClassLevels(admin);
    await moveClassLevel(admin, grade2.id, "up");
    expect(await order(admin)).toEqual(["Grade 2", "Grade 1", "Grade 3"]);
    await moveClassLevel(admin, grade2.id, "up"); // already first: no change
    await moveClassLevel(admin, grade2.id, "down");
    await moveClassLevel(admin, grade2.id, "down");
    expect(await order(admin)).toEqual(["Grade 1", "Grade 3", "Grade 2"]);
  });

  it("refuses a name already used in either language", async () => {
    await rejectsWith(createClassLevel(admin, { nameSo: "Fasalka 1", nameEn: "Something else" }), "NAME_TAKEN");
    await rejectsWith(createClassLevel(admin, { nameSo: "Kale", nameEn: "Grade 1" }), "NAME_TAKEN");
  });

  it("keeps each School's levels separate", async () => {
    await createClassLevel(otherAdmin, { nameSo: "Fasalka 1", nameEn: "Grade 1" });
    expect(await order(otherAdmin)).toEqual(["Grade 1"]);
    const foreign = (await listClassLevels(otherAdmin))[0];
    await rejectsWith(moveClassLevel(admin, foreign.id, "down"), "NOT_FOUND");
    await rejectsWith(deleteClassLevel(admin, foreign.id), "NOT_FOUND");
  });

  it("refuses changes from a registrar", async () => {
    await rejectsWith(createClassLevel(registrar, { nameSo: "X", nameEn: "X" }), "FORBIDDEN");
  });
});

describe("subjects and class level subjects", () => {
  it("normalises subject codes and refuses duplicates", async () => {
    const math = await createSubject(admin, { code: " math ", nameSo: "Xisaab", nameEn: "Mathematics" });
    expect(math?.code).toBe("MATH");
    await rejectsWith(createSubject(admin, { code: "MATH", nameSo: "Xisaab 2", nameEn: "Maths 2" }), "NAME_TAKEN");
    await rejectsWith(createSubject(admin, { code: "bad code!", nameSo: "X", nameEn: "X" }), "INVALID_INPUT");
  });

  it("sets which subjects a class level takes, and replaces the set on each save", async () => {
    const chem = await createSubject(admin, { code: "CHEM", nameSo: "Kimisteri", nameEn: "Chemistry" });
    const [math] = (await listSubjects(admin)).filter((s) => s.code === "MATH");
    const [grade1] = await listClassLevels(admin);

    await setClassLevelSubjects(admin, grade1.id, [math.id, chem!.id, math.id]);
    let level = (await listClassLevels(admin)).find((l) => l.id === grade1.id)!;
    expect(level.subjects.map((s) => s.subjectId).sort()).toEqual([math.id, chem!.id].sort());

    await setClassLevelSubjects(admin, grade1.id, [math.id]);
    level = (await listClassLevels(admin)).find((l) => l.id === grade1.id)!;
    expect(level.subjects.map((s) => s.subjectId)).toEqual([math.id]);
  });

  it("refuses another School's subject, and deleting a subject still taught", async () => {
    const foreign = await createSubject(otherAdmin, { code: "BIO", nameSo: "Bayooloji", nameEn: "Biology" });
    const [grade1] = await listClassLevels(admin);
    await rejectsWith(setClassLevelSubjects(admin, grade1.id, [foreign!.id]), "NOT_FOUND");

    const [math] = (await listSubjects(admin)).filter((s) => s.code === "MATH");
    await rejectsWith(deleteSubject(admin, math.id), "IN_USE");
    await setClassLevelSubjects(admin, grade1.id, []);
    await deleteSubject(admin, math.id);
    expect((await listSubjects(admin)).map((s) => s.code)).toEqual(["CHEM"]);
  });

  it("deleting a class level removes its subject list with it", async () => {
    const [chem] = await listSubjects(admin);
    const level = await createClassLevel(admin, { nameSo: "Fasalka 9", nameEn: "Grade 9" });
    await setClassLevelSubjects(admin, level!.id, [chem.id]);
    await deleteClassLevel(admin, level!.id);
    expect((await order(admin)).includes("Grade 9")).toBe(false);
  });
});
