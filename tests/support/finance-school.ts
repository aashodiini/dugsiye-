import { randomInt, randomUUID } from "node:crypto";
import { roleCan, type Permission, type SchoolRole } from "@/modules/authorization/permissions";
import { addMonths, lastDayOf, monthKey, monthOf } from "@/modules/finance/common";
import { createFeeCategory, setFeePrices } from "@/modules/finance/fees";
import { issueInvoices, previewInvoices } from "@/modules/finance/invoices";
import { registerStudent } from "@/modules/students/students";
import { forSchool } from "@/server/database/school";
import { platformDb } from "@/server/platform/db";

type Ctx = Parameters<typeof issueInvoices>[0];
export const thisMonth = monthOf(new Date());
export const month = (offset = 0) => monthKey(addMonths(thisMonth, offset));
let n = 0;

// A School with two Branches, two class levels, a section in each place, and a
// year around today. Each call makes a new one, so counts and totals are exact.
export async function makeFinanceSchool() {
  const run = randomUUID().slice(0, 8);
  const db = platformDb();
  const user = await db.user.create({ data: { id: `fin-${run}`, name: "C", email: `fin-${run}@example.com` } });
  const school = await db.school.create({
    data: {
      name: `Finance ${run}`,
      slug: `finance-${run}`,
      schoolCode: `FI-${run}`,
      createdById: user.id,
      branches: {
        create: [
          { code: "HODAN", nameSo: "Hodan", nameEn: "Hodan" },
          { code: "WADAJIR", nameSo: "Wadajir", nameEn: "Wadajir" },
        ],
      },
      // From three months ago to the end of the month after next.
      academicYears: { create: { name: "Y", startDate: addMonths(thisMonth, -3), endDate: lastDayOf(addMonths(thisMonth, 2)) } },
      enrollmentPeriods: { create: { startDate: addMonths(thisMonth, -3), endDate: addMonths(thisMonth, 3) } },
      classLevels: {
        create: [
          { nameSo: "Fasalka 1", nameEn: "Grade 1", levelOrder: 1 },
          { nameSo: "Fasalka 2", nameEn: "Grade 2", levelOrder: 2 },
        ],
      },
      memberships: { create: { userId: user.id, role: "SCHOOL_ADMIN", status: "ACTIVE" } },
    },
    include: { branches: true, academicYears: true, classLevels: { orderBy: { levelOrder: "asc" } }, memberships: true },
  });
  const ctx = (role: SchoolRole, branchIds: string[] = []): Ctx => ({
    school: { id: school.id, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
    can: (p: Permission) => roleCan(role, p),
    branchIds,
    membershipId: school.memberships[0].id,
    role,
  });
  const admin = ctx("SCHOOL_ADMIN");
  const [hodan, wadajir] = ["HODAN", "WADAJIR"].map((c) => school.branches.find((b) => b.code === c)!.id);
  const [grade1, grade2] = school.classLevels.map((l) => l.id);
  const yearId = school.academicYears[0].id;
  const section = async (branchId: string, classLevelId: string) =>
    (
      await db.section.create({
        data: { schoolId: school.id, branchId, academicYearId: yearId, classLevelId, letter: "A" },
      })
    ).id;
  const sections = {
    hodan1: await section(hodan, grade1),
    hodan2: await section(hodan, grade2),
    wadajir1: await section(wadajir, grade1),
  };
  const fee = async (kind: "MONTHLY" | "ONE_OFF", nameEn: string, prices: Record<string, string>) => {
    const category = (await createFeeCategory(admin, { kind, nameSo: `${nameEn} so`, nameEn }))!;
    await setFeePrices(admin, {
      academicYearId: yearId,
      prices: Object.entries(prices).map(([classLevelId, amount]) => ({ classLevelId, feeCategoryId: category.id, amount })),
    });
    return category.id;
  };
  const student = async (branchId: string, sectionId: string | null) => {
    const result = await registerStudent(
      admin,
      {
        givenName: `Arday${++n}`, fatherName: "Cali", grandfatherName: "Nuur", gender: "MALE",
        dateOfBirth: "2015-01-01", branchId, sectionId, admissionNumber: "",
      },
      { fullName: "Cali Nuur", phoneNumber: `+25261${randomInt(1e6, 1e7 - 1)}`, relationship: "FATHER", preferredLocale: "en" },
    );
    if (result.status !== "registered") throw new Error("expected registration");
    return result.studentId;
  };
  // Pretends the student was put in their section in an earlier month.
  const enrolledSince = (studentId: string, startedOn: Date) =>
    forSchool(school.id, (db) => db.enrollment.updateMany({ where: { studentId }, data: { startedOn } }));
  // Previews, then issues exactly what was shown.
  const bill = async (c: Ctx, branchId: string, m = month()) => {
    const { count, totalCents } = await previewInvoices(c, { branchId, month: m });
    return issueInvoices(c, { branchId, month: m, expectedCount: count, expectedTotalCents: totalCents });
  };
  return { schoolId: school.id, ctx, admin, hodan, wadajir, grade1, grade2, yearId, sections, fee, student, enrolledSince, bill };
}
