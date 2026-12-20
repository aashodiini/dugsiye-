// Seeds the TEST database for one end-to-end run: a School with a Branch and an
// invited School Administrator. Prints the ids as JSON for the Playwright test.
// Run by tests/e2e/global-setup.ts; refuses anything but the test database.

import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";

process.env.APP_DATABASE_URL = process.env.TEST_APP_DATABASE_URL;
process.env.PLATFORM_DATABASE_URL = process.env.TEST_PLATFORM_DATABASE_URL;
if (!process.env.PLATFORM_DATABASE_URL?.includes("/dugsiye_test")) {
  throw new Error("e2e-seed only runs against dugsiye_test");
}

const { disconnectSchoolDb } = await import("@/server/database/school");
const { disconnectPlatformDb, platformDb } = await import("@/server/platform/db");
const { createInvitation } = await import("@/server/platform/invitations");

const run = randomUUID().slice(0, 8);
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000);
const db = platformDb();
const creator = await db.user.create({
  data: { id: `e2e-${run}`, name: "E2E", email: `e2e-${run}@example.com` },
});
const school = await db.school.create({
  data: {
    name: `E2E Dugsi ${run}`,
    slug: `e2e-${run}`,
    schoolCode: `E2E-${run}`,
    createdById: creator.id,
    branches: { create: { code: "MAIN", nameSo: "Xarunta", nameEn: "Main" } },
  },
});
const adminPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
await createInvitation({
  schoolId: school.id,
  contact: { phoneNumber: adminPhone },
  inviteeName: "Maamule E2E",
  role: "SCHOOL_ADMIN",
  invitedById: creator.id,
});

// A second School with structure already in place, for the sections test.
// The same administrator is invited, plus a teacher limited to Hodan.
const sectionsSchool = await db.school.create({
  data: {
    name: `E2E Sections ${run}`,
    slug: `e2e-sections-${run}`,
    schoolCode: `E2S-${run}`,
    createdById: creator.id,
    branches: {
      create: [
        { code: "HODAN", nameSo: "Laanta Hodan", nameEn: "Hodan Branch" },
        { code: "WADAJIR", nameSo: "Laanta Wadajir", nameEn: "Wadajir Branch" },
      ],
    },
    academicYears: {
      // Always the current year, whenever the tests run.
      create: { name: "2026–2027", startDate: daysFromNow(-60), endDate: daysFromNow(200) },
    },
    classLevels: {
      create: [
        { nameSo: "Fasalka 1", nameEn: "Grade 1", levelOrder: 1 },
        { nameSo: "Fasalka 2", nameEn: "Grade 2", levelOrder: 2 },
        { nameSo: "Fasalka 3", nameEn: "Grade 3", levelOrder: 3 },
      ],
    },
    enrollmentPeriods: { create: { startDate: daysFromNow(-5), endDate: daysFromNow(5) } },
    subjects: {
      create: [
        { code: "MATH", nameSo: "Xisaab", nameEn: "Mathematics" },
        { code: "SOM", nameSo: "Af-Soomaali", nameEn: "Somali" },
      ],
    },
  },
  include: { branches: true, academicYears: true, classLevels: true, subjects: true },
});
// Fasalka 3 takes both subjects and already has section 3-A at Hodan, for the
// teaching test (the sections test only touches Fasalka 1 and 2).
const grade3 = sectionsSchool.classLevels.find((l) => l.levelOrder === 3)!;
const hodanBranch = sectionsSchool.branches.find((b) => b.code === "HODAN")!;
await db.classLevelSubject.createMany({
  data: sectionsSchool.subjects.map((s) => ({ schoolId: sectionsSchool.id, classLevelId: grade3.id, subjectId: s.id })),
});
await db.section.create({
  data: {
    schoolId: sectionsSchool.id,
    branchId: hodanBranch.id,
    academicYearId: sectionsSchool.academicYears[0].id,
    classLevelId: grade3.id,
    letter: "A",
  },
});
// Its own administrator, so no one phone runs into the 5-codes-an-hour limit.
const sectionsAdminPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
await createInvitation({
  schoolId: sectionsSchool.id,
  contact: { phoneNumber: sectionsAdminPhone },
  inviteeName: "Maamule E2E",
  role: "SCHOOL_ADMIN",
  invitedById: creator.id,
});
const calendarAdminPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
await createInvitation({
  schoolId: sectionsSchool.id,
  contact: { phoneNumber: calendarAdminPhone },
  inviteeName: "Maamule Kalandar",
  role: "SCHOOL_ADMIN",
  invitedById: creator.id,
});
// For the students test: an administrator, and a Registrar limited to Hodan.
const studentsAdminPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
const registrarPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
await createInvitation({
  schoolId: sectionsSchool.id,
  contact: { phoneNumber: studentsAdminPhone },
  inviteeName: "Maamule Ardayda",
  role: "SCHOOL_ADMIN",
  invitedById: creator.id,
});
await createInvitation({
  schoolId: sectionsSchool.id,
  contact: { phoneNumber: registrarPhone },
  inviteeName: "Diiwaan Hodan",
  role: "REGISTRAR",
  branchIds: [hodanBranch.id],
  invitedById: creator.id,
});
const teacherPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
await createInvitation({
  schoolId: sectionsSchool.id,
  contact: { phoneNumber: teacherPhone },
  inviteeName: "Macallin E2E",
  role: "TEACHER",
  branchIds: [sectionsSchool.branches.find((b) => b.code === "HODAN")!.id],
  invitedById: creator.id,
});

// A School of its own for the finance test, so billing counts are exact: two
// students in Fasalka 1-A, an administrator, and an Accountant at its Branch.
const financeSchool = await db.school.create({
  data: {
    name: `E2E Finance ${run}`,
    slug: `e2e-finance-${run}`,
    schoolCode: `E2F-${run}`,
    createdById: creator.id,
    branches: { create: { code: "HODAN", nameSo: "Laanta Hodan", nameEn: "Hodan Branch" } },
    academicYears: { create: { name: "2026–2027", startDate: daysFromNow(-60), endDate: daysFromNow(200) } },
    classLevels: { create: { nameSo: "Fasalka 1", nameEn: "Grade 1", levelOrder: 1 } },
  },
  include: { branches: true, academicYears: true, classLevels: true },
});
const financeIds = { schoolId: financeSchool.id, branchId: financeSchool.branches[0].id };
const financeSection = await db.section.create({
  data: {
    ...financeIds,
    academicYearId: financeSchool.academicYears[0].id,
    classLevelId: financeSchool.classLevels[0].id,
    letter: "A",
  },
});
for (const [i, givenName] of ["Maryan", "Yuusuf"].entries()) {
  const student = await db.student.create({
    data: {
      ...financeIds, givenName, fatherName: "Cali", grandfatherName: "Nuur", admissionNumber: `000${i + 1}`,
      gender: i === 0 ? "FEMALE" : "MALE", dateOfBirth: new Date("2016-01-01"),
    },
  });
  const guardian = await db.guardian.create({
    data: { schoolId: financeSchool.id, fullName: "Cali Nuur Faarax", phoneNumber: `+25261${randomInt(1_000_000, 9_999_999)}`, preferredLocale: i === 0 ? "en" : "so" },
  });
  await db.guardianStudent.create({
    data: { schoolId: financeSchool.id, studentId: student.id, guardianId: guardian.id, relationship: "FATHER", isPrimaryContact: true, isFeePayer: true },
  });
  await db.enrollment.create({
    data: {
      schoolId: financeSchool.id, studentId: student.id, sectionId: financeSection.id,
      academicYearId: financeSection.academicYearId, startedOn: daysFromNow(-1),
    },
  });
}
const financeAdminPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
const accountantPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
await createInvitation({
  schoolId: financeSchool.id, contact: { phoneNumber: financeAdminPhone }, inviteeName: "Maamule Maaliyad",
  role: "SCHOOL_ADMIN", invitedById: creator.id,
});
await createInvitation({
  schoolId: financeSchool.id, contact: { phoneNumber: accountantPhone }, inviteeName: "Xisaabiye Hodan",
  role: "ACCOUNTANT", branchIds: [financeIds.branchId], invitedById: creator.id,
});

console.log(JSON.stringify({ schoolId: school.id, adminPhone, sectionsAdminPhone, calendarAdminPhone, studentsAdminPhone, registrarPhone, financeAdminPhone, accountantPhone, teacherPhone }));
await disconnectSchoolDb();
await disconnectPlatformDb();
