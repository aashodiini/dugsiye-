import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AcademicError } from "@/modules/academics/common";
import { addSection, deleteSection, listSections, sectionName } from "@/modules/academics/sections";
import { createClassLevel, deleteClassLevel } from "@/modules/academics/structure";
import { createAcademicYear, deleteAcademicYear } from "@/modules/academics/years";
import { roleCan, type Permission } from "@/modules/authorization/permissions";
import { disconnectSchoolDb } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";

// CONTEXT.md: Section. Letters A, B, C… per Branch, year, and class level.

const run = randomUUID().slice(0, 8);
type Ctx = Parameters<typeof addSection>[0];
let admin: Ctx;
let other: Ctx;
let hodanTeacher: Ctx;
let hodan: string;
let wadajir: string;
let yearId: string;
let levelId: string;

const context = (schoolId: string, role: "SCHOOL_ADMIN" | "TEACHER", branchIds: string[] = []): Ctx => ({
  school: { id: schoolId, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
  can: (p: Permission) => roleCan(role, p),
  branchIds,
});
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new AcademicError(code));
const letters = async (ctx: Ctx, branchId?: string) =>
  (await listSections(ctx, yearId)).filter((s) => !branchId || s.branchId === branchId).map((s) => s.letter);

beforeAll(async () => {
  const db = platformDb();
  const creator = await db.user.create({ data: { id: `sections-${run}`, name: "C", email: `sections-${run}@example.com` } });
  const make = (tag: string) =>
    db.school.create({
      data: {
        name: `Sections ${tag} ${run}`,
        slug: `sections-${tag}-${run}`,
        schoolCode: `SC${tag}-${run}`,
        createdById: creator.id,
        branches: {
          create: [
            { code: "HODAN", nameSo: "Hodan", nameEn: "Hodan" },
            { code: "WADAJIR", nameSo: "Wadajir", nameEn: "Wadajir" },
          ],
        },
      },
      include: { branches: true },
    });
  const [a, b] = await Promise.all([make("a"), make("b")]);
  hodan = a.branches.find((x) => x.code === "HODAN")!.id;
  wadajir = a.branches.find((x) => x.code === "WADAJIR")!.id;
  admin = context(a.id, "SCHOOL_ADMIN");
  hodanTeacher = context(a.id, "TEACHER", [hodan]);
  other = context(b.id, "SCHOOL_ADMIN");
  yearId = (await createAcademicYear(admin, { name: "2026–2027", startDate: "2026-09-01", endDate: "2027-06-30" }))!.id;
  levelId = (await createClassLevel(admin, { nameSo: "Fasalka 2", nameEn: "Grade 2" }))!.id;
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("sections", () => {
  it("names sections after the class level", () => {
    expect(sectionName({ nameSo: "Fasalka 2", nameEn: "Grade 2" }, "A", "so")).toBe("Fasalka 2-A");
    expect(sectionName({ nameSo: "Fasalka 2", nameEn: "Grade 2" }, "A", "en")).toBe("Grade 2-A");
  });

  it("letters sections A, B, C… separately for each Branch", async () => {
    const input = { branchId: hodan, academicYearId: yearId, classLevelId: levelId };
    await addSection(admin, input);
    await addSection(admin, input);
    await addSection(admin, input);
    await addSection(admin, { ...input, branchId: wadajir });
    expect(await letters(admin, hodan)).toEqual(["A", "B", "C"]);
    expect(await letters(admin, wadajir)).toEqual(["A"]);
  });

  it("reuses the first free letter after a deletion", async () => {
    const b = (await listSections(admin, yearId)).find((s) => s.branchId === hodan && s.letter === "B")!;
    await deleteSection(admin, b.id);
    await addSection(admin, { branchId: hodan, academicYearId: yearId, classLevelId: levelId });
    expect(await letters(admin, hodan)).toEqual(["A", "B", "C"]);
  });

  it("gives each of several simultaneous additions its own letter", async () => {
    const input = { branchId: wadajir, academicYearId: yearId, classLevelId: levelId };
    await Promise.all([addSection(admin, input), addSection(admin, input), addSection(admin, input)]);
    expect(await letters(admin, wadajir)).toEqual(["A", "B", "C", "D"]);
  });

  it("shows Branch-limited staff only their own Branches' sections", async () => {
    expect(new Set(await letters(hodanTeacher)).size).toBeGreaterThan(0);
    const branches = new Set((await listSections(hodanTeacher, yearId)).map((s) => s.branchId));
    expect([...branches]).toEqual([hodan]);
  });

  it("refuses another School's Branch, year, or class level", async () => {
    await rejectsWith(addSection(other, { branchId: hodan, academicYearId: yearId, classLevelId: levelId }), "NOT_FOUND");
    const [section] = await listSections(admin, yearId);
    await rejectsWith(deleteSection(other, section.id), "NOT_FOUND");
  });

  it("keeps a class level or year that has sections from being deleted", async () => {
    await rejectsWith(deleteClassLevel(admin, levelId), "IN_USE");
    await rejectsWith(deleteAcademicYear(admin, yearId), "IN_USE");
  });
});
