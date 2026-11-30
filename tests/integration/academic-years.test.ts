import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AcademicError,
  createAcademicYear,
  createTerm,
  currentAcademicYear,
  deleteAcademicYear,
  listAcademicYears,
  updateAcademicYear,
} from "@/modules/academics/years";
import { roleCan, type Permission } from "@/modules/authorization/permissions";
import { disconnectSchoolDb, forSchool } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";

// CONTEXT.md: Academic year and term. The database refuses overlapping years,
// overlapping terms, and terms outside their year.

const run = randomUUID().slice(0, 8);
type Ctx = Parameters<typeof createAcademicYear>[0];
let admin: Ctx;
let otherAdmin: Ctx;
let teacher: Ctx;

const context = (schoolId: string, role: "SCHOOL_ADMIN" | "TEACHER"): Ctx => ({
  school: { id: schoolId, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
  can: (p: Permission) => roleCan(role, p),
});

const rejectsWith = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toThrow(new AcademicError(code));

beforeAll(async () => {
  const db = platformDb();
  const creator = await db.user.create({
    data: { id: `years-${run}`, name: "Creator", email: `years-${run}@example.com` },
  });
  const make = (tag: string) =>
    db.school.create({
      data: { name: `Years ${tag} ${run}`, slug: `years-${tag}-${run}`, schoolCode: `YR${tag}-${run}`, createdById: creator.id },
    });
  const [a, b] = await Promise.all([make("a"), make("b")]);
  admin = context(a.id, "SCHOOL_ADMIN");
  teacher = context(a.id, "TEACHER");
  otherAdmin = context(b.id, "SCHOOL_ADMIN");
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("academic years", () => {
  it("creates years and lists them newest first, with their terms", async () => {
    const y1 = await createAcademicYear(admin, { name: "2025–2026", startDate: "2025-09-01", endDate: "2026-06-30" });
    await createAcademicYear(admin, { name: "2026–2027", startDate: "2026-09-01", endDate: "2027-06-30" });
    await createTerm(admin, {
      academicYearId: y1!.id,
      nameSo: "Xilliga 1",
      nameEn: "Term 1",
      startDate: "2025-09-01",
      endDate: "2025-12-20",
    });
    const years = await listAcademicYears(admin);
    expect(years.map((y) => y.name)).toEqual(["2026–2027", "2025–2026"]);
    expect(years[1].terms.map((t) => t.nameEn)).toEqual(["Term 1"]);
  });

  it("refuses a year that overlaps another", async () => {
    await rejectsWith(
      createAcademicYear(admin, { name: "Overlap", startDate: "2026-06-01", endDate: "2026-09-15" }),
      "DATES_OVERLAP",
    );
  });

  it("refuses a year that ends before it starts, or a name already used", async () => {
    await rejectsWith(
      createAcademicYear(admin, { name: "Backwards", startDate: "2030-06-01", endDate: "2030-01-01" }),
      "INVALID_DATES",
    );
    await rejectsWith(
      createAcademicYear(admin, { name: "2025–2026", startDate: "2031-09-01", endDate: "2032-06-30" }),
      "NAME_TAKEN",
    );
  });

  it("lets another School use the same dates and names", async () => {
    await expect(
      createAcademicYear(otherAdmin, { name: "2025–2026", startDate: "2025-09-01", endDate: "2026-06-30" }),
    ).resolves.toMatchObject({ name: "2025–2026" });
    expect((await listAcademicYears(otherAdmin)).map((y) => y.name)).toEqual(["2025–2026"]);
  });

  it("knows the current year from today's date", async () => {
    expect((await currentAcademicYear(admin, "2026-01-15"))?.name).toBe("2025–2026");
    expect(await currentAcademicYear(admin, "2026-07-15")).toBeNull(); // summer holiday
  });

  it("refuses school-structure changes from a teacher", async () => {
    await rejectsWith(
      createAcademicYear(teacher, { name: "Nope", startDate: "2040-09-01", endDate: "2041-06-30" }),
      "FORBIDDEN",
    );
  });
});

describe("terms", () => {
  let yearId: string;

  beforeAll(async () => {
    yearId = (await createAcademicYear(admin, { name: "2027–2028", startDate: "2027-09-01", endDate: "2028-06-30" }))!.id;
    await createTerm(admin, { academicYearId: yearId, nameSo: "Xilliga 1", nameEn: "Term 1", startDate: "2027-09-01", endDate: "2027-12-20" });
  });

  it("refuses a term outside its year", async () => {
    await rejectsWith(
      createTerm(admin, { academicYearId: yearId, nameSo: "Xilliga 3", nameEn: "Term 3", startDate: "2028-04-01", endDate: "2028-07-15" }),
      "TERM_OUTSIDE_YEAR",
    );
  });

  it("refuses a term that overlaps another term", async () => {
    await rejectsWith(
      createTerm(admin, { academicYearId: yearId, nameSo: "Xilliga 2", nameEn: "Term 2", startDate: "2027-12-01", endDate: "2028-03-31" }),
      "DATES_OVERLAP",
    );
  });

  it("refuses shortening a year so that a term falls outside it", async () => {
    await rejectsWith(
      updateAcademicYear(admin, yearId, { name: "2027–2028", startDate: "2027-10-01", endDate: "2028-06-30" }),
      "TERM_OUTSIDE_YEAR",
    );
  });

  it("refuses a term for another School's year", async () => {
    const foreignYear = (await listAcademicYears(otherAdmin))[0];
    await rejectsWith(
      createTerm(admin, { academicYearId: foreignYear.id, nameSo: "X", nameEn: "X", startDate: "2025-09-01", endDate: "2025-10-01" }),
      "NOT_FOUND",
    );
  });

  it("deletes a year together with its terms, but not another School's year", async () => {
    const foreignYear = (await listAcademicYears(otherAdmin))[0];
    await rejectsWith(deleteAcademicYear(admin, foreignYear.id), "NOT_FOUND");
    await deleteAcademicYear(admin, yearId);
    const terms = await forSchool(admin.school.id, (db) => db.term.findMany({ where: { academicYearId: yearId } }));
    expect(terms).toEqual([]);
  });
});
