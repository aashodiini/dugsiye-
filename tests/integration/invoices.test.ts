import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roleCan, type Permission, type SchoolRole } from "@/modules/authorization/permissions";
import { addMonths, FinanceError, lastDayOf, monthKey, monthOf } from "@/modules/finance/common";
import { createFeeCategory, deleteFeeCategory, listFeePrices, setFeePrices } from "@/modules/finance/fees";
import {
  addCharge,
  getInvoice,
  issueAhead,
  issueInvoices,
  listInvoices,
  previewInvoices,
  removeCharge,
  studentAccount,
} from "@/modules/finance/invoices";
import { StudentError } from "@/modules/students/common";
import { enrollStudent, withdrawStudent } from "@/modules/students/enrollment";
import { registerStudent } from "@/modules/students/students";
import { disconnectSchoolDb, forSchool } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";

// CONTEXT.md: Fee structure, Monthly invoice, Issued invoice, No discounts.
// Every test gets its own School, so counts and totals are exact.

type Ctx = Parameters<typeof issueInvoices>[0];
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new FinanceError(code));
const thisMonth = monthOf(new Date());
const month = (offset = 0) => monthKey(addMonths(thisMonth, offset));
let n = 0;

async function makeSchool() {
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
  return { id: school.id, ctx, admin, hodan, wadajir, grade1, grade2, yearId, sections, fee, student, enrolledSince, bill };
}

let other: Awaited<ReturnType<typeof makeSchool>>;
beforeAll(async () => {
  other = await makeSchool();
}, 30_000);
afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("the fee structure", () => {
  it("saves, changes, and clears prices, refusing bad amounts", async () => {
    const s = await makeSchool();
    const tuition = await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25.50", [s.grade2]: "30" });
    const prices = async () =>
      Object.fromEntries((await listFeePrices(s.admin, s.yearId)).map((p) => [p.classLevelId, p.amountCents]));
    expect(await prices()).toEqual({ [s.grade1]: 2550, [s.grade2]: 3000 });

    const set = (amount: string, ctx = s.admin) =>
      setFeePrices(ctx, { academicYearId: s.yearId, prices: [{ classLevelId: s.grade1, feeCategoryId: tuition, amount }] });
    await set("");
    expect(await prices()).toEqual({ [s.grade2]: 3000 });
    for (const bad of ["0", "-5", "abc", "1.234"]) await rejectsWith(set(bad), "INVALID_AMOUNT");
    await rejectsWith(deleteFeeCategory(s.admin, tuition), "IN_USE");
    await rejectsWith(createFeeCategory(s.admin, { kind: "ONE_OFF", nameSo: "X", nameEn: "Tuition" }), "NAME_TAKEN");

    // The same at every Branch, so only School-wide staff change it.
    await rejectsWith(set("20", s.ctx("ACCOUNTANT", [s.hodan])), "FORBIDDEN");
    await rejectsWith(set("20", s.ctx("REGISTRAR")), "FORBIDDEN");
    await rejectsWith(set("20", other.admin), "NOT_FOUND");
  });
});

describe("issuing a month's invoices", () => {
  it("bills the Branch's students at their class level's price, with gapless numbers", async () => {
    const s = await makeSchool();
    await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25", [s.grade2]: "30" });
    await s.fee("MONTHLY", "Transport", { [s.grade2]: "5.50" });
    await s.student(s.hodan, s.sections.hodan1);
    const second = await s.student(s.hodan, s.sections.hodan2);
    await s.student(s.hodan, null); // not in a section: not billed
    await s.student(s.wadajir, s.sections.wadajir1); // another Branch

    const accountant = s.ctx("ACCOUNTANT", [s.hodan]);
    expect(await previewInvoices(accountant, { branchId: s.hodan, month: month() })).toEqual({
      count: 2, totalCents: 6050, missingPrices: [], alreadyIssued: 0, tooEarly: false,
    });
    await s.bill(accountant, s.hodan);
    const { invoices } = await listInvoices(accountant, { branchId: s.hodan, month: month() });
    expect(invoices.map((i) => [i.number, i.totalCents])).toEqual([[1, 2500], [2, 3550]]);
    const printed = (await getInvoice(accountant, invoices[1].id))!;
    expect(printed.studentId).toBe(second);
    expect(printed.lines.map((l) => l.nameEn)).toEqual(["Tuition", "Transport"]);
    expect(printed.feePayer?.preferredLocale).toBe("en");
    expect(printed.dueOn >= printed.issuedOn).toBe(true);

    // Nothing left to bill; a newcomer gets the next number.
    expect((await s.bill(accountant, s.hodan)).count).toBe(0);
    await s.student(s.hodan, s.sections.hodan1);
    await s.bill(accountant, s.hodan);
    expect((await listInvoices(accountant, { branchId: s.hodan, month: month() })).invoices.at(-1)?.number).toBe(3);
    await s.bill(s.admin, s.wadajir);
    expect((await listInvoices(s.admin, { branchId: s.wadajir, month: month() })).invoices[0].number).toBe(1);
  });

  it("never bills a student twice, even when two people press the button together", async () => {
    const s = await makeSchool();
    await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
    for (let i = 0; i < 3; i++) await s.student(s.hodan, s.sections.hodan1);
    const request = { branchId: s.hodan, month: month(), expectedCount: 3, expectedTotalCents: 7500 };
    const results = await Promise.allSettled([issueInvoices(s.admin, request), issueInvoices(s.admin, request)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await listInvoices(s.admin, { branchId: s.hodan, month: month() })).count).toBe(3);
  });

  it("refuses when prices changed after the preview, or a class level has none", async () => {
    const s = await makeSchool();
    await s.student(s.hodan, s.sections.hodan1);
    const empty = { branchId: s.hodan, month: month(), expectedCount: 0, expectedTotalCents: 0 };
    expect((await previewInvoices(s.admin, empty)).missingPrices.map((l) => l.nameEn)).toEqual(["Grade 1"]);
    await rejectsWith(issueInvoices(s.admin, empty), "MISSING_PRICE");

    const tuition = await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
    const seen = await previewInvoices(s.admin, empty);
    await setFeePrices(s.admin, {
      academicYearId: s.yearId,
      prices: [{ classLevelId: s.grade1, feeCategoryId: tuition, amount: "40" }],
    });
    await rejectsWith(
      issueInvoices(s.admin, { ...empty, expectedCount: seen.count, expectedTotalCents: seen.totalCents }),
      "CHANGED",
    );
    expect((await studentAccount(s.admin, (await s.student(s.hodan, null)))).invoices).toEqual([]);
    expect((await listInvoices(s.admin, empty)).count).toBe(0);
  });

  it("bills from the month a student was put in a section, whatever the day, and not after they leave", async () => {
    const s = await makeSchool();
    await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25", [s.grade2]: "30" });
    const id = await s.student(s.hodan, s.sections.hodan1);
    const count = async (offset: number) => (await previewInvoices(s.admin, { branchId: s.hodan, month: month(offset) })).count;
    expect([await count(-1), await count(0), await count(1)]).toEqual([0, 1, 1]);

    await s.enrolledSince(id, lastDayOf(addMonths(thisMonth, -2))); // the last day of that month still counts
    expect([await count(-3), await count(-2), await count(-1)]).toEqual([0, 1, 1]);
    expect(await count(3)).toBe(0); // after the academic year

    // Moving up mid-month: this month is billed at the new level, last month at the old one.
    await enrollStudent(s.admin, id, s.sections.hodan2);
    const cents = async (offset: number) => (await previewInvoices(s.admin, { branchId: s.hodan, month: month(offset) })).totalCents;
    expect([await cents(-1), await cents(0)]).toEqual([2500, 3000]);

    await withdrawStudent(s.admin, id, "Left");
    expect(await count(1)).toBe(0);
  });

  it("goes no further ahead than next month, and stays within a Branch and School", async () => {
    const s = await makeSchool();
    await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
    await s.student(s.hodan, s.sections.hodan1);
    await s.bill(s.admin, s.hodan, month(1));
    await rejectsWith(s.bill(s.admin, s.hodan, month(2)), "TOO_EARLY");

    const atWadajir = s.ctx("ACCOUNTANT", [s.wadajir]);
    await rejectsWith(s.bill(atWadajir, s.hodan), "FORBIDDEN");
    await rejectsWith(listInvoices(atWadajir, { branchId: s.hodan, month: month(1) }), "FORBIDDEN");
    await rejectsWith(s.bill(s.ctx("REGISTRAR"), s.hodan), "FORBIDDEN");
    await rejectsWith(s.bill(other.admin, s.hodan), "NOT_FOUND");
    const [invoice] = (await listInvoices(s.admin, { branchId: s.hodan, month: month(1) })).invoices;
    expect(await getInvoice(atWadajir, invoice.id)).toBeNull();
    expect(await getInvoice(other.admin, invoice.id)).toBeNull();
  });
});

describe("one-off fees", () => {
  it("take the fee structure's price and go on the next invoice, once", async () => {
    const s = await makeSchool();
    await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
    const uniform = await s.fee("ONE_OFF", "Uniform", { [s.grade1]: "12" });
    const id = await s.student(s.hodan, s.sections.hodan1);
    await addCharge(s.admin, id, uniform);
    await addCharge(s.admin, id, uniform);
    const [extra] = (await studentAccount(s.admin, id)).waiting;
    await removeCharge(s.admin, id, extra.id);

    await s.bill(s.admin, s.hodan);
    const account = await studentAccount(s.admin, id);
    expect(account.waiting).toEqual([]);
    expect(account.invoices.map((i) => i.totalCents)).toEqual([3700]);
    const [line] = (await getInvoice(s.admin, account.invoices[0].id))!.lines.filter((l) => l.chargeId);
    await rejectsWith(removeCharge(s.admin, id, line.chargeId!), "ALREADY_BILLED");

    // After this month's invoice, another uniform waits for next month's.
    await addCharge(s.admin, id, uniform);
    await s.bill(s.admin, s.hodan, month(1));
    expect((await studentAccount(s.admin, id)).invoices.map((i) => i.totalCents)).toEqual([3700, 3700]);
  });

  it("are refused without a price, for a monthly fee, or for a student not in a section", async () => {
    const s = await makeSchool();
    const tuition = await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
    const exam = await s.fee("ONE_OFF", "Exam", { [s.grade2]: "4" });
    const id = await s.student(s.hodan, s.sections.hodan1);
    await rejectsWith(addCharge(s.admin, id, exam), "MISSING_PRICE");
    await rejectsWith(addCharge(s.admin, id, tuition), "MISSING_PRICE");
    await rejectsWith(addCharge(s.admin, await s.student(s.hodan, null), exam), "NOT_ENROLLED");
    await expect(addCharge(s.ctx("ACCOUNTANT", [s.wadajir]), id, exam)).rejects.toThrow(new StudentError("NOT_FOUND"));
  });
});

describe("paying ahead", () => {
  it("issues the student's next unbilled months, stopping at the end of the year", async () => {
    const s = await makeSchool();
    await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
    const id = await s.student(s.hodan, s.sections.hodan1);
    await s.student(s.hodan, s.sections.hodan1); // someone else, untouched
    await s.bill(s.admin, s.hodan);
    const issued = await issueAhead(s.ctx("ACCOUNTANT", [s.hodan]), id, 5);
    expect(issued.map(monthKey)).toEqual([month(1), month(2)]);
    await rejectsWith(issueAhead(s.admin, id, 1), "NOTHING_TO_BILL");
    expect((await previewInvoices(s.admin, { branchId: s.hodan, month: month(1) })).count).toBe(1);
  });
});

describe("what the database itself refuses", () => {
  it("won't change or delete an issued invoice, for the School's role or the platform's", async () => {
    const s = await makeSchool();
    await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
    await s.student(s.hodan, s.sections.hodan1);
    await s.bill(s.admin, s.hodan);
    const asSchool = (work: Parameters<typeof forSchool>[1]) => forSchool(s.id, work);
    await expect(asSchool((db) => db.invoiceLine.updateMany({ data: { amountCents: 1 } }))).rejects.toThrow(/permission denied/);
    await expect(asSchool((db) => db.invoiceLine.deleteMany())).rejects.toThrow(/permission denied/);
    await expect(asSchool((db) => db.studentInvoice.deleteMany())).rejects.toThrow(/permission denied/);
    await expect(
      platformDb().invoiceLine.updateMany({ where: { schoolId: s.id }, data: { amountCents: 1 } }),
    ).rejects.toThrow(/permission denied/);
  });
});
