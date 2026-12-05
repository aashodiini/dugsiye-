import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assignTeacher, myAssignments, teachingOverview } from "@/modules/academics/assignments";
import { AcademicError } from "@/modules/academics/common";
import { addSection } from "@/modules/academics/sections";
import { createClassLevel, createSubject, setClassLevelSubjects } from "@/modules/academics/structure";
import { createAcademicYear } from "@/modules/academics/years";
import { roleCan, type Permission } from "@/modules/authorization/permissions";
import { disconnectSchoolDb, forSchool } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";

// CONTEXT.md: Teacher assignment. Only active teachers at the section's
// Branch, only subjects the class level takes, one teacher per subject.

const run = randomUUID().slice(0, 8);
type Ctx = Parameters<typeof assignTeacher>[0];
type Role = "SCHOOL_ADMIN" | "REGISTRAR" | "ACCOUNTANT" | "TEACHER";
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new AcademicError(code));

let schoolId: string;
let admin: Ctx;
let hodan: string;
let wadajir: string;
let yearId: string;
let section: { id: string };
let math: string;
let chem: string;
let bio: string;
const members: Record<string, string> = {};

const ctxFor = (role: Role, membershipId = "", branchIds: string[] = []): Ctx => ({
  school: { id: schoolId, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
  can: (p: Permission) => roleCan(role, p),
  branchIds,
  membershipId,
});

async function member(tag: string, role: Role, branchIds: string[] = [], status: "ACTIVE" | "SUSPENDED" = "ACTIVE") {
  const db = platformDb();
  const user = await db.user.create({ data: { id: `${tag}-${run}`, name: `${tag} name`, email: `${tag}-${run}@example.com` } });
  const m = await db.schoolMembership.create({
    data: { schoolId, userId: user.id, role, status, branches: { create: branchIds.map((branchId) => ({ branchId })) } },
  });
  members[tag] = m.id;
  return m.id;
}

beforeAll(async () => {
  const db = platformDb();
  const creator = await db.user.create({ data: { id: `assign-${run}`, name: "C", email: `assign-${run}@example.com` } });
  const school = await db.school.create({
    data: {
      name: `Assign ${run}`,
      slug: `assign-${run}`,
      schoolCode: `AS-${run}`,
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
  schoolId = school.id;
  hodan = school.branches.find((b) => b.code === "HODAN")!.id;
  wadajir = school.branches.find((b) => b.code === "WADAJIR")!.id;
  admin = ctxFor("SCHOOL_ADMIN", await member("admin", "SCHOOL_ADMIN"));

  yearId = (await createAcademicYear(admin, { name: "2026–2027", startDate: "2026-09-01", endDate: "2027-06-30" }))!.id;
  const level = (await createClassLevel(admin, { nameSo: "Fasalka 3", nameEn: "Grade 3" }))!;
  math = (await createSubject(admin, { code: "MATH", nameSo: "Xisaab", nameEn: "Mathematics" }))!.id;
  chem = (await createSubject(admin, { code: "CHEM", nameSo: "Kimisteri", nameEn: "Chemistry" }))!.id;
  bio = (await createSubject(admin, { code: "BIO", nameSo: "Bayooloji", nameEn: "Biology" }))!.id;
  await setClassLevelSubjects(admin, level.id, [math, chem]); // not Biology
  section = (await addSection(admin, { branchId: hodan, academicYearId: yearId, classLevelId: level.id }))!;

  await member("hodanTeacher", "TEACHER", [hodan]);
  await member("wadajirTeacher", "TEACHER", [wadajir]);
  await member("anywhereTeacher", "TEACHER");
  await member("suspendedTeacher", "TEACHER", [], "SUSPENDED");
  await member("registrar", "REGISTRAR");
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("assignTeacher", () => {
  it("assigns a teacher who works at the section's Branch, and shows them in the overview", async () => {
    await assignTeacher(admin, { sectionId: section.id, subjectId: math, membershipId: members.hodanTeacher });
    const [row] = await teachingOverview(admin, yearId);
    expect(row.subjects.map((s) => [s.subject.code, s.teacherName])).toEqual([
      ["CHEM", null],
      ["MATH", "hodanTeacher name"],
    ]);
    // Only teachers who can work at Hodan are offered.
    expect(row.teachers.map((t) => t.name)).toEqual(["anywhereTeacher name", "hodanTeacher name"]);
  });

  it("replaces the teacher for a subject, and clears it", async () => {
    await assignTeacher(admin, { sectionId: section.id, subjectId: math, membershipId: members.anywhereTeacher });
    let [row] = await teachingOverview(admin, yearId);
    expect(row.subjects.find((s) => s.subject.code === "MATH")?.teacherName).toBe("anywhereTeacher name");
    await assignTeacher(admin, { sectionId: section.id, subjectId: math, membershipId: null });
    [row] = await teachingOverview(admin, yearId);
    expect(row.subjects.find((s) => s.subject.code === "MATH")?.teacherName).toBeNull();
  });

  it("refuses a teacher from another Branch, a suspended teacher, and anyone who isn't a teacher", async () => {
    const input = { sectionId: section.id, subjectId: chem };
    await rejectsWith(assignTeacher(admin, { ...input, membershipId: members.wadajirTeacher }), "WRONG_BRANCH");
    await rejectsWith(assignTeacher(admin, { ...input, membershipId: members.suspendedTeacher }), "NOT_ACTIVE");
    await rejectsWith(assignTeacher(admin, { ...input, membershipId: members.registrar }), "NOT_A_TEACHER");
    await rejectsWith(assignTeacher(admin, { ...input, membershipId: members.admin }), "NOT_A_TEACHER");
  });

  it("refuses a subject the class level doesn't take", async () => {
    await rejectsWith(
      assignTeacher(admin, { sectionId: section.id, subjectId: bio, membershipId: members.hodanTeacher }),
      "NOT_TAUGHT",
    );
  });

  it("is refused to anyone without teacher.assign", async () => {
    await rejectsWith(
      assignTeacher(ctxFor("REGISTRAR", members.registrar), { sectionId: section.id, subjectId: chem, membershipId: members.hodanTeacher }),
      "FORBIDDEN",
    );
  });
});

describe("what the database itself refuses", () => {
  it("won't store an assignment for a non-teacher even when the service is bypassed", async () => {
    const level = await forSchool(schoolId, (db) => db.section.findUniqueOrThrow({ where: { id: section.id } }));
    await expect(
      forSchool(schoolId, (db) =>
        db.teacherAssignment.create({
          data: { membershipId: members.registrar, sectionId: section.id, classLevelId: level.classLevelId, subjectId: chem },
        }),
      ),
    ).rejects.toThrow();
  });

  it("won't let a subject be untaught at a level while someone teaches it", async () => {
    await assignTeacher(admin, { sectionId: section.id, subjectId: chem, membershipId: members.hodanTeacher });
    const levelId = (await forSchool(schoolId, (db) => db.section.findUniqueOrThrow({ where: { id: section.id } }))).classLevelId;
    await rejectsWith(setClassLevelSubjects(admin, levelId, [math]), "IN_USE");
  });

  it("won't let a teacher's role change while they have classes", async () => {
    await expect(
      platformDb().schoolMembership.update({ where: { id: members.hodanTeacher }, data: { role: "REGISTRAR" } }),
    ).rejects.toThrow();
  });
});

describe("myAssignments", () => {
  it("lists only the signed-in teacher's own classes", async () => {
    const mine = await myAssignments(ctxFor("TEACHER", members.hodanTeacher, [hodan]), yearId);
    expect(mine.map((a) => a.classLevelSubject.subject.code)).toEqual(["CHEM"]);
    expect(await myAssignments(ctxFor("TEACHER", members.anywhereTeacher), yearId)).toEqual([]);
  });
});
