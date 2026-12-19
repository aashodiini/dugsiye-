import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createClosure,
  deleteClosure,
  listClosures,
  openDays,
  setWeeklyDaysOff,
  weeklyDaysOff,
} from "@/modules/academics/calendar";
import { AcademicError } from "@/modules/academics/common";
import { roleCan, type Permission } from "@/modules/authorization/permissions";
import { disconnectSchoolDb, forSchool } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";

// CONTEXT.md: School calendar, Closure. 2027-03-01 is a Monday, so
// 2027-03-05 is the Friday of that week.

const run = randomUUID().slice(0, 8);
type Ctx = Parameters<typeof createClosure>[0];
let admin: Ctx;
let other: Ctx;
let hodanTeacher: Ctx;
let hodan: string;
let wadajir: string;

const context = (schoolId: string, role: "SCHOOL_ADMIN" | "TEACHER", branchIds: string[] = []): Ctx => ({
  school: { id: schoolId, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
  can: (p: Permission) => roleCan(role, p),
  branchIds,
});
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new AcademicError(code));
const closure = (over: Partial<Parameters<typeof createClosure>[1]> = {}) => ({
  branchId: null,
  nameSo: "Ciid",
  nameEn: "Eid",
  startDate: "2027-03-02",
  endDate: "2027-03-03",
  ...over,
});

beforeAll(async () => {
  const db = platformDb();
  const creator = await db.user.create({ data: { id: `cal-${run}`, name: "C", email: `cal-${run}@example.com` } });
  const make = (tag: string) =>
    db.school.create({
      data: {
        name: `Calendar ${tag} ${run}`,
        slug: `calendar-${tag}-${run}`,
        schoolCode: `CA${tag}-${run}`,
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
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("weekly days off", () => {
  it("is Friday until the School chooses, and each School has its own", async () => {
    expect(await weeklyDaysOff(admin)).toEqual([5]);
    await setWeeklyDaysOff(admin, [5, 4, 5]);
    expect(await weeklyDaysOff(admin)).toEqual([4, 5]);
    expect(await weeklyDaysOff(other)).toEqual([5]);
    expect(await openDays(admin, hodan, "2027-03-01", "2027-03-07")).toEqual([
      "2027-03-01", "2027-03-02", "2027-03-03", "2027-03-06", "2027-03-07",
    ]);
    await setWeeklyDaysOff(admin, [5]);
  });

  it("refuses closing every day, an unknown day, and staff who can't manage the calendar", async () => {
    await rejectsWith(setWeeklyDaysOff(admin, [1, 2, 3, 4, 5, 6, 7]), "NO_OPEN_DAYS");
    await rejectsWith(setWeeklyDaysOff(admin, [8]), "INVALID_INPUT");
    await rejectsWith(setWeeklyDaysOff(hodanTeacher, [5]), "FORBIDDEN");
    expect(await weeklyDaysOff(admin)).toEqual([5]);
  });
});

describe("closures", () => {
  it("closes every Branch for a whole-School closure, and only one for a Branch closure", async () => {
    const eid = (await createClosure(admin, closure()))!;
    const flood = (await createClosure(admin, closure({
      branchId: wadajir, nameSo: "Daad", nameEn: "Flood", startDate: "2027-03-03", endDate: "2027-03-04",
    })))!;

    expect(await openDays(admin, hodan, "2027-03-01", "2027-03-06")).toEqual(["2027-03-01", "2027-03-04", "2027-03-06"]);
    expect(await openDays(admin, wadajir, "2027-03-01", "2027-03-06")).toEqual(["2027-03-01", "2027-03-06"]);

    // Hodan staff see the School's closure but not Wadajir's.
    expect((await listClosures(hodanTeacher)).map((c) => c.nameEn)).toEqual(["Eid"]);
    expect((await listClosures(admin)).map((c) => c.nameEn)).toEqual(["Eid", "Flood"]);

    await deleteClosure(admin, eid.id);
    expect(await openDays(admin, hodan, "2027-03-01", "2027-03-03")).toEqual(["2027-03-01", "2027-03-02", "2027-03-03"]);
    await deleteClosure(admin, flood.id);
  });

  it("counts a closure that only partly overlaps the dates asked about", async () => {
    const long = (await createClosure(admin, closure({ startDate: "2027-02-20", endDate: "2027-03-01" })))!;
    expect(await openDays(admin, hodan, "2027-03-01", "2027-03-02")).toEqual(["2027-03-02"]);
    await deleteClosure(admin, long.id);
  });

  it("refuses backwards dates, missing names, and staff who can't manage the calendar", async () => {
    await rejectsWith(createClosure(admin, closure({ startDate: "2027-03-09", endDate: "2027-03-08" })), "INVALID_DATES");
    await rejectsWith(createClosure(admin, closure({ nameSo: " " })), "INVALID_INPUT");
    await rejectsWith(createClosure(hodanTeacher, closure({ branchId: hodan })), "FORBIDDEN");
  });

  it("keeps Branch-limited managers to their own Branches", async () => {
    // No role is like this today; the service must not depend on that.
    const hodanManager: Ctx = { ...admin, branchIds: [hodan] };
    await rejectsWith(createClosure(hodanManager, closure()), "FORBIDDEN");
    await rejectsWith(createClosure(hodanManager, closure({ branchId: wadajir })), "FORBIDDEN");
    const own = (await createClosure(hodanManager, closure({ branchId: hodan })))!;
    await deleteClosure(hodanManager, own.id);
  });

  it("never reaches another School's Branches or closures", async () => {
    await rejectsWith(createClosure(other, closure({ branchId: hodan })), "NOT_FOUND");
    await rejectsWith(openDays(other, hodan, "2027-03-01", "2027-03-02"), "NOT_FOUND");
    const mine = (await createClosure(admin, closure()))!;
    await rejectsWith(deleteClosure(other, mine.id), "NOT_FOUND");
    expect(await listClosures(other)).toEqual([]);
    await deleteClosure(admin, mine.id);
  });
});

describe("what the database itself refuses", () => {
  it("won't store a closure for another School's Branch, or a week with no open day", async () => {
    await expect(
      forSchool(other.school.id, (db) =>
        db.closure.create({
          data: { branchId: hodan, nameSo: "X", nameEn: "X", startDate: new Date("2027-03-01"), endDate: new Date("2027-03-01") },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      forSchool(other.school.id, (db) => db.schoolWeek.create({ data: { daysOff: [1, 2, 3, 4, 5, 6, 7] } })),
    ).rejects.toThrow();
  });
});
