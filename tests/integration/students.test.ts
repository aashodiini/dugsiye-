import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AcademicError } from "@/modules/academics/common";
import {
  admissionStatus,
  createEnrollmentPeriod,
  deleteEnrollmentPeriod,
  listEnrollmentPeriods,
} from "@/modules/academics/enrollment-periods";
import { roleCan, type Permission, type SchoolRole } from "@/modules/authorization/permissions";
import { StudentError } from "@/modules/students/common";
import {
  enrollableSections,
  enrollStudent,
  readmitStudent,
  transferStudent,
  withdrawStudent,
} from "@/modules/students/enrollment";
import { addGuardian, removeGuardian, setGuardianDuty, updateGuardian } from "@/modules/students/guardians";
import {
  getStudent,
  listStudents,
  registerStudent,
  studentName,
  suggestAdmissionNumber,
  updateStudent,
} from "@/modules/students/students";
import { disconnectSchoolDb, forSchool } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";

// CONTEXT.md: Student name, Admission number, Registration, Guardian, Guardian
// match, Enrollment, Branch transfer.

const run = randomUUID().slice(0, 8);
type Ctx = Parameters<typeof registerStudent>[0];
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new StudentError(code));
const phone = () => `+25261${randomInt(1_000_000, 9_999_999)}`;
const isoDay = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function makeSchool(tag: string) {
  const db = platformDb();
  const creator = await db.user.create({
    data: { id: `stu-${tag}-${run}`, name: "C", email: `stu-${tag}-${run}@example.com` },
  });
  const school = await db.school.create({
    data: {
      name: `Students ${tag} ${run}`,
      slug: `students-${tag}-${run}`,
      schoolCode: `SU${tag.toUpperCase()}-${run}`,
      createdById: creator.id,
      branches: {
        create: [
          { code: "HODAN", nameSo: "Hodan", nameEn: "Hodan" },
          { code: "WADAJIR", nameSo: "Wadajir", nameEn: "Wadajir" },
        ],
      },
      // One year that has ended, and one running now.
      academicYears: {
        create: [
          { name: "Old", startDate: new Date(isoDay(-600)), endDate: new Date(isoDay(-300)) },
          { name: "Now", startDate: new Date(isoDay(-60)), endDate: new Date(isoDay(200)) },
        ],
      },
      enrollmentPeriods: { create: { startDate: new Date(isoDay(-2)), endDate: new Date(isoDay(2)) } },
      classLevels: { create: { nameSo: "Fasalka 1", nameEn: "Grade 1", levelOrder: 1 } },
      subjects: { create: { code: "MATH", nameSo: "Xisaab", nameEn: "Mathematics" } },
    },
    include: { branches: true, academicYears: true, classLevels: true, subjects: true },
  });
  const branch = (code: string) => school.branches.find((b) => b.code === code)!.id;
  const year = (name: string) => school.academicYears.find((y) => y.name === name)!.id;
  const section = async (branchId: string, letter: string, academicYearId = year("Now")) =>
    (
      await db.section.create({
        data: { schoolId: school.id, branchId, academicYearId, classLevelId: school.classLevels[0].id, letter },
      })
    ).id;
  const ctx = (role: SchoolRole, branchIds: string[] = [], membershipId: string = randomUUID()): Ctx => ({
    school: { id: school.id, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
    can: (p: Permission) => roleCan(role, p),
    branchIds,
    membershipId,
    role,
  });
  return { school, hodan: branch("HODAN"), wadajir: branch("WADAJIR"), oldYear: year("Old"), section, ctx };
}

let a: Awaited<ReturnType<typeof makeSchool>>;
let b: Awaited<ReturnType<typeof makeSchool>>;
let admin: Ctx;
let hodanRegistrar: Ctx;
let hodanA: string;
let hodanB: string;
let wadajirA: string;
let hodanOld: string;

let n = 0;
const person = (over: object = {}) => ({
  givenName: `Magac${++n}`,
  fatherName: "Cali",
  grandfatherName: "Xasan",
  gender: "FEMALE" as const,
  dateOfBirth: "2015-04-01",
  branchId: a.hodan,
  sectionId: null as string | null,
  admissionNumber: "",
  ...over,
});
const father = (over: object = {}) => ({
  fullName: "Cali Xasan Nuur",
  phoneNumber: phone(),
  relationship: "FATHER" as const,
  preferredLocale: "so" as const,
  ...over,
});
async function register(ctx: Ctx, over: object = {}, guardian: object = {}) {
  const result = await registerStudent(ctx, person(over), father(guardian));
  if (result.status !== "registered") throw new Error("expected the student to be registered");
  return result;
}
const history = async (id: string) =>
  (await getStudent(admin, id))!.enrollments.map((e) => `${e.section.branch.code}-${e.section.letter}:${e.status}`).sort();

beforeAll(async () => {
  a = await makeSchool("a");
  b = await makeSchool("b");
  admin = a.ctx("SCHOOL_ADMIN");
  hodanRegistrar = a.ctx("REGISTRAR", [a.hodan]);
  hodanA = await a.section(a.hodan, "A");
  hodanB = await a.section(a.hodan, "B");
  wadajirA = await a.section(a.wadajir, "A");
  hodanOld = await a.section(a.hodan, "A", a.oldYear);
}, 30_000);

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("admission numbers", () => {
  it("are given in order, skip ones already typed in, and are separate for each School", async () => {
    expect(await suggestAdmissionNumber(admin)).toBe("0001");
    await register(admin, { admissionNumber: "0002" });
    expect((await register(admin)).admissionNumber).toBe("0001");
    expect(await suggestAdmissionNumber(admin)).toBe("0003");
    expect((await register(admin)).admissionNumber).toBe("0003");
    expect((await register(admin, { admissionNumber: " hs/17 " })).admissionNumber).toBe("HS/17");
    expect(await suggestAdmissionNumber(b.ctx("SCHOOL_ADMIN"))).toBe("0001");
  });

  it("are never shared by Registrars saving at the same moment", async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => register(hodanRegistrar)));
    expect(new Set(results.map((r) => r.admissionNumber)).size).toBe(4);
  });

  it("are refused when taken or malformed, saving nothing", async () => {
    const before = (await listStudents(admin, {})).total;
    await rejectsWith(register(admin, { admissionNumber: "0001" }), "NUMBER_TAKEN");
    await rejectsWith(register(admin, { admissionNumber: "bad number!" }), "INVALID_NUMBER");
    expect((await listStudents(admin, {})).total).toBe(before);
  });
});

describe("enrollment periods", () => {
  it("close registration to everyone outside their dates, and open it again", async () => {
    const other = await makeSchool("p");
    const boss = other.ctx("SCHOOL_ADMIN");
    const [current] = await listEnrollmentPeriods(boss);
    await deleteEnrollmentPeriod(boss, current.id);
    await createEnrollmentPeriod(boss, { startDate: isoDay(-40), endDate: isoDay(-3) });
    await createEnrollmentPeriod(boss, { startDate: isoDay(30), endDate: isoDay(40) });

    const inOther = () => register(boss, { branchId: other.hodan });
    await rejectsWith(inOther(), "REGISTRATION_CLOSED");
    expect(await admissionStatus(boss)).toEqual({ open: false, nextStart: new Date(`${isoDay(30)}T00:00:00.000Z`) });

    await createEnrollmentPeriod(boss, { startDate: isoDay(-1), endDate: isoDay(1) });
    expect((await admissionStatus(boss)).open).toBe(true);
    await inOther();
  });

  it("can't overlap or run backwards, and only School-wide administrators set them", async () => {
    const refuse = (ctx: Ctx, startDate: string, endDate: string, code: string) =>
      expect(createEnrollmentPeriod(ctx, { startDate, endDate })).rejects.toThrow(new AcademicError(code));
    await refuse(admin, isoDay(1), isoDay(9), "DATES_OVERLAP");
    await refuse(admin, isoDay(90), isoDay(80), "INVALID_DATES");
    await refuse(a.ctx("REGISTRAR"), isoDay(80), isoDay(90), "FORBIDDEN");
    const [mine] = await listEnrollmentPeriods(admin);
    await expect(deleteEnrollmentPeriod(b.ctx("SCHOOL_ADMIN"), mine.id)).rejects.toThrow(new AcademicError("NOT_FOUND"));
  });
});

describe("registration", () => {
  it("saves the name parts, guardian duties, and enrollment together", async () => {
    const { studentId } = await register(hodanRegistrar, {
      givenName: " Faadumo  Zahra ",
      greatGrandfatherName: "Nuur",
      motherFullName: "",
      sectionId: hodanA,
    });
    const student = (await getStudent(admin, studentId))!;
    expect(studentName(student)).toBe("Faadumo Zahra Cali Xasan Nuur");
    expect(student.motherFullName).toBeNull();
    expect(student.guardians).toMatchObject([{ relationship: "FATHER", isPrimaryContact: true, isFeePayer: true }]);
    expect(await history(studentId)).toEqual(["HODAN-A:ACTIVE"]);
  });

  it("requires gender, a sensible date of birth, and a guardian with a real phone number", async () => {
    await rejectsWith(register(admin, { gender: undefined }), "INVALID_INPUT");
    await rejectsWith(register(admin, { dateOfBirth: "" }), "INVALID_INPUT");
    await rejectsWith(register(admin, { dateOfBirth: isoDay(5) }), "INVALID_BIRTH_DATE");
    await rejectsWith(register(admin, {}, { fullName: " " }), "INVALID_INPUT");
    await rejectsWith(register(admin, {}, { phoneNumber: "123" }), "INVALID_PHONE");
  });

  it("saves nothing at all if the section can't be used", async () => {
    const before = (await listStudents(admin, {})).total;
    await rejectsWith(register(admin, { sectionId: wadajirA }), "SECTION_AT_OTHER_BRANCH");
    await rejectsWith(register(admin, { sectionId: hodanOld }), "YEAR_ENDED");
    expect((await listStudents(admin, {})).total).toBe(before);
  });

  it("is refused at another Branch, and to staff who don't register students", async () => {
    await rejectsWith(register(hodanRegistrar, { branchId: a.wadajir }), "FORBIDDEN");
    await rejectsWith(register(a.ctx("ACCOUNTANT")), "FORBIDDEN");
    await rejectsWith(register(a.ctx("TEACHER")), "FORBIDDEN");
  });

  it("asks before saving a second student with the same three names", async () => {
    const first = await register(admin, { givenName: "Isku", motherFullName: "Hodan Warsame" });
    const again = person({ givenName: "ISKU" });
    const review = await registerStudent(admin, again, father());
    expect(review).toMatchObject({
      status: "review",
      duplicates: [{ admissionNumber: first.admissionNumber, motherFullName: "Hodan Warsame" }],
      guardianMatches: [],
    });
    expect((await listStudents(admin, { search: "isku" })).total).toBe(1);
    expect(await registerStudent(admin, { ...again, confirmDuplicate: true }, father())).toMatchObject({
      status: "registered",
    });
  });
});

describe("guardian match", () => {
  it("never links a known phone by itself: the Registrar links or adds a new person", async () => {
    const shared = phone();
    const first = await register(admin, { givenName: "Walaal" }, { phoneNumber: shared });
    const second = person();
    const review = await registerStudent(admin, second, father({ phoneNumber: shared }));
    if (review.status !== "review") throw new Error("expected a review");
    expect(review.guardianMatches).toMatchObject([{ fullName: "Cali Xasan Nuur", children: ["Walaal Cali Xasan"] }]);

    const linked = await registerStudent(
      admin,
      second,
      father({ phoneNumber: shared, choice: review.guardianMatches[0].id }),
    );
    if (linked.status !== "registered") throw new Error("expected registration");
    const guardianOf = async (id: string) => (await getStudent(admin, id))!.guardians[0].guardianId;
    expect(await guardianOf(linked.studentId)).toBe(await guardianOf(first.studentId));

    const neighbour = await register(admin, {}, { phoneNumber: shared, fullName: "Deris", choice: "new" });
    expect(await guardianOf(neighbour.studentId)).not.toBe(await guardianOf(first.studentId));

    // Searching the phone finds every child behind it.
    expect((await listStudents(admin, { search: shared.replace("+252", "0") })).total).toBe(3);
  });

  it("refuses a chosen guardian who doesn't have that phone", async () => {
    const someone = await register(admin);
    const other = (await getStudent(admin, someone.studentId))!.guardians[0].guardianId;
    await rejectsWith(register(admin, {}, { choice: other }), "NOT_FOUND");
  });
});

describe("guardian duties", () => {
  it("always leave one primary contact and one fee payer", async () => {
    const { studentId } = await register(admin);
    await addGuardian(admin, studentId, father({ fullName: "Hooyo", relationship: "MOTHER" }));
    const links = async () => (await getStudent(admin, studentId))!.guardians;
    const dad = (await links()).find((g) => g.relationship === "FATHER")!.guardianId;
    const mum = (await links()).find((g) => g.relationship === "MOTHER")!.guardianId;

    await setGuardianDuty(admin, studentId, mum, "primaryContact");
    expect((await links()).filter((g) => g.isPrimaryContact).map((g) => g.guardianId)).toEqual([mum]);
    expect((await links()).filter((g) => g.isFeePayer).map((g) => g.guardianId)).toEqual([dad]);

    await rejectsWith(removeGuardian(admin, studentId, dad), "GUARDIAN_HAS_DUTY");
    await setGuardianDuty(admin, studentId, mum, "feePayer");
    await removeGuardian(admin, studentId, dad);
    expect(await links()).toHaveLength(1);
  });

  it("updates a guardian for all their children, but only through a student one can see", async () => {
    const shared = phone();
    const one = await register(admin, {}, { phoneNumber: shared });
    const match = await registerStudent(admin, person({ branchId: a.wadajir }), father({ phoneNumber: shared }));
    if (match.status !== "review") throw new Error("expected a review");
    const guardianId = match.guardianMatches[0].id;
    const two = await register(admin, { branchId: a.wadajir }, { phoneNumber: shared, choice: guardianId });

    const change = { fullName: "Cali Cusub", phoneNumber: "0615550123", preferredLocale: "en" as const };
    await rejectsWith(updateGuardian(hodanRegistrar, two.studentId, guardianId, change), "NOT_FOUND");
    await updateGuardian(hodanRegistrar, one.studentId, guardianId, change);
    expect((await getStudent(admin, two.studentId))!.guardians[0].guardian).toMatchObject({
      fullName: "Cali Cusub",
      phoneNumber: "+252615550123",
      preferredLocale: "en",
    });
  });
});

describe("enrollment and transfer", () => {
  it("moves a student between sections, keeping the history", async () => {
    const { studentId } = await register(admin, { sectionId: hodanA });
    await enrollStudent(hodanRegistrar, studentId, hodanB);
    expect(await history(studentId)).toEqual(["HODAN-A:TRANSFERRED", "HODAN-B:ACTIVE"]);
    await rejectsWith(enrollStudent(admin, studentId, hodanB), "ALREADY_IN_SECTION");
    await rejectsWith(enrollStudent(admin, studentId, wadajirA), "SECTION_AT_OTHER_BRANCH");
    await rejectsWith(enrollStudent(admin, studentId, hodanOld), "YEAR_ENDED");
  });

  it("leaves one active enrollment when two people move the student at once", async () => {
    const { studentId } = await register(admin);
    await Promise.allSettled([enrollStudent(admin, studentId, hodanA), enrollStudent(admin, studentId, hodanB)]);
    expect((await history(studentId)).filter((h) => h.endsWith(":ACTIVE"))).toHaveLength(1);
  });

  it("transfers between Branches: administrators only, same student, history kept", async () => {
    const { studentId, admissionNumber } = await register(admin, { sectionId: hodanA });
    const to = { branchId: a.wadajir, sectionId: wadajirA };
    await rejectsWith(transferStudent(a.ctx("REGISTRAR"), studentId, to), "FORBIDDEN");
    await rejectsWith(transferStudent(admin, studentId, { branchId: a.hodan, sectionId: null }), "SAME_BRANCH");
    // A section at the wrong Branch undoes the whole transfer.
    await rejectsWith(transferStudent(admin, studentId, { ...to, sectionId: hodanB }), "SECTION_AT_OTHER_BRANCH");
    expect(await history(studentId)).toEqual(["HODAN-A:ACTIVE"]);

    await transferStudent(admin, studentId, to);
    expect(await history(studentId)).toEqual(["HODAN-A:TRANSFERRED", "WADAJIR-A:ACTIVE"]);
    expect((await getStudent(admin, studentId))!.admissionNumber).toBe(admissionNumber);
    expect(await getStudent(hodanRegistrar, studentId)).toBeNull(); // no longer at Hodan
  });

  it("withdraws a student with a reason, and takes them back", async () => {
    const { studentId } = await register(admin, { sectionId: hodanA });
    await rejectsWith(withdrawStudent(admin, studentId, " "), "REASON_REQUIRED");
    await withdrawStudent(admin, studentId, "Moved to Kismayo");
    expect(await history(studentId)).toEqual(["HODAN-A:WITHDRAWN"]);
    await rejectsWith(enrollStudent(admin, studentId, hodanB), "NOT_ACTIVE");
    await readmitStudent(admin, studentId);
    await enrollStudent(admin, studentId, hodanA);
    expect(await history(studentId)).toEqual(["HODAN-A:ACTIVE", "HODAN-A:WITHDRAWN"]);
  });
});

describe("who sees which students", () => {
  it("limits staff to their Branches, for reading and changing", async () => {
    const { studentId } = await register(admin, { branchId: a.wadajir, givenName: "Wadajirka" });
    expect((await listStudents(hodanRegistrar, { search: "Wadajirka" })).total).toBe(0);
    expect((await listStudents(hodanRegistrar, { branchId: a.wadajir })).total).toBe(0);
    expect(await getStudent(hodanRegistrar, studentId)).toBeNull();
    await rejectsWith(withdrawStudent(hodanRegistrar, studentId, "x"), "NOT_FOUND");
    expect((await enrollableSections(hodanRegistrar)).map((s) => s.branchId)).not.toContain(a.wadajir);
  });

  it("limits a teacher to students in sections they teach now", async () => {
    const db = platformDb();
    const user = await db.user.create({ data: { id: `stu-t-${run}`, name: "T", email: `stu-t-${run}@example.com` } });
    const membership = await db.schoolMembership.create({
      data: { schoolId: a.school.id, userId: user.id, role: "TEACHER", status: "ACTIVE" },
    });
    const ids = { classLevelId: a.school.classLevels[0].id, subjectId: a.school.subjects[0].id };
    await db.classLevelSubject.create({ data: { schoolId: a.school.id, ...ids } });
    await db.teacherAssignment.create({
      data: { schoolId: a.school.id, membershipId: membership.id, sectionId: hodanB, ...ids },
    });
    const teacher = a.ctx("TEACHER", [], membership.id);
    const mine = await register(admin, { givenName: "Ardaygeyga", sectionId: hodanB });
    const notMine = await register(admin, { givenName: "Ardaykale", sectionId: hodanA });

    expect(await getStudent(teacher, mine.studentId)).not.toBeNull();
    expect(await getStudent(teacher, notMine.studentId)).toBeNull();
    await enrollStudent(admin, mine.studentId, hodanA); // moved out of the teacher's section
    expect(await getStudent(teacher, mine.studentId)).toBeNull();
  });

  it("never reaches another School's students, Branches, or sections", async () => {
    const outsider = b.ctx("SCHOOL_ADMIN");
    const { studentId } = await register(admin);
    expect(await getStudent(outsider, studentId)).toBeNull();
    expect((await listStudents(outsider, {})).total).toBe(0);
    await rejectsWith(updateStudent(outsider, studentId, { ...person(), admissionNumber: "X1" }), "NOT_FOUND");
    await rejectsWith(register(outsider, { branchId: a.hodan }), "NOT_FOUND");
    await rejectsWith(register(outsider, { branchId: b.hodan, sectionId: hodanA }), "SECTION_NOT_FOUND");
  });
});

describe("editing and searching", () => {
  it("corrects details, and refuses another student's number", async () => {
    const { studentId } = await register(admin, { givenName: "Khalad" });
    const fixed = { ...person({ givenName: "Saxan", gender: "MALE" as const }), admissionNumber: "SAX-1" };
    await updateStudent(admin, studentId, fixed);
    expect(await getStudent(admin, studentId)).toMatchObject({ givenName: "Saxan", gender: "MALE", admissionNumber: "SAX-1" });
    await rejectsWith(updateStudent(admin, studentId, { ...fixed, admissionNumber: "0001" }), "NUMBER_TAKEN");
  });

  it("matches every word against the names or number, in pages", async () => {
    await register(admin, { givenName: "Raadi", fatherName: "Guuleed", grandfatherName: "Faarax" });
    expect((await listStudents(admin, { search: "guul raadi" })).total).toBe(1);
    expect((await listStudents(admin, { search: "raadi cumar" })).total).toBe(0);
    expect((await listStudents(admin, { search: "SAX-1" })).students[0].givenName).toBe("Saxan");
    const all = await listStudents(admin, {});
    const second = await listStudents(admin, { page: 2 });
    expect(all.students).toHaveLength(25);
    const firstIds = all.students.map((s) => s.id);
    expect(second.students.some((s) => firstIds.includes(s.id))).toBe(false);
  });
});

describe("what the database itself refuses", () => {
  it("won't store two active enrollments in a year, or two primary contacts", async () => {
    const { studentId } = await register(admin, { sectionId: hodanA });
    await expect(
      forSchool(a.school.id, async (db) => {
        const current = await db.enrollment.findFirstOrThrow({ where: { studentId } });
        await db.enrollment.create({
          data: { studentId, sectionId: hodanB, academicYearId: current.academicYearId, startedOn: new Date() },
        });
      }),
    ).rejects.toThrow();
    await expect(
      forSchool(a.school.id, async (db) => {
        const guardian = await db.guardian.create({ data: { fullName: "X", phoneNumber: phone() } });
        await db.guardianStudent.create({
          data: { studentId, guardianId: guardian.id, relationship: "OTHER", isPrimaryContact: true },
        });
      }),
    ).rejects.toThrow();
  });
});
