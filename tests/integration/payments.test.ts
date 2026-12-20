import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { FinanceError, today } from "@/modules/finance/common";
import { getInvoice, issueAhead, issueInvoices, previewInvoices, studentAccount } from "@/modules/finance/invoices";
import {
  adjustInvoice,
  createArrangement,
  getReceipt,
  recordPayment,
  reversePayment,
  revokeArrangement,
  type PaymentInput,
} from "@/modules/finance/payments";
import { dailyCash, debts } from "@/modules/finance/reports";
import { StudentError } from "@/modules/students/common";
import { transferStudent } from "@/modules/students/enrollment";
import { disconnectSchoolDb, forSchool } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";
import { makeFinanceSchool, month } from "../support/finance-school";

// CONTEXT.md: Payment, Receipt, Reversal, Partial payment, Payment
// arrangement, Financial adjustment, Outstanding balance, Daily cash.

type Ctx = Parameters<typeof recordPayment>[0];
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new FinanceError(code));

// A student at Hodan on $25 a month, already invoiced for `months` months.
async function billed(months = 1) {
  const s = await makeFinanceSchool();
  await s.fee("MONTHLY", "Tuition", { [s.grade1]: "25" });
  const id = await s.student(s.hodan, s.sections.hodan1);
  await issueAhead(s.admin, id, months);
  const accountant = s.ctx("ACCOUNTANT", [s.hodan]);
  const owed = async () => (await studentAccount(s.admin, id)).invoices.map((i) => i.outstandingCents).reverse();
  const pay = async (amount: string, how: Partial<PaymentInput> = {}, ctx: Ctx = accountant) =>
    recordPayment(ctx, id, {
      amount,
      method: "CASH",
      expectedOutstandingCents: (await owed()).reduce((a, b) => a + b, 0),
      ...how,
    });
  return { ...s, id, accountant, owed, pay };
}

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("recording a payment", () => {
  it("pays the oldest invoices first, and gives a receipt in the fee payer's language", async () => {
    const s = await billed(3);
    expect(await s.owed()).toEqual([2500, 2500, 2500]);
    const { paymentId } = await s.pay("50");
    expect(await s.owed()).toEqual([0, 0, 2500]);

    const receipt = (await getReceipt(s.accountant, paymentId))!;
    expect(receipt).toMatchObject({ receiptNumber: 1, amountCents: 5000, method: "CASH", reference: null });
    expect(receipt.allocations.map((a) => a.amountCents)).toEqual([2500, 2500]);
    expect(receipt.feePayer?.preferredLocale).toBe("en");
    const next = await s.pay("25");
    expect((await getReceipt(s.accountant, next.paymentId))!.receiptNumber).toBe(2);
    await rejectsWith(s.pay("5"), "NOTHING_OWED");
  });

  it("refuses more than is owed, bad amounts, and a balance that has changed", async () => {
    const s = await billed();
    await rejectsWith(s.pay("25.01"), "MORE_THAN_OWED");
    for (const bad of ["0", "-25", "abc"]) await rejectsWith(s.pay(bad), "INVALID_AMOUNT");
    await rejectsWith(s.pay("25", { expectedOutstandingCents: 5000 }), "CHANGED");
    expect(await s.owed()).toEqual([2500]);
  });

  it("records a double click, or two cashiers at once, only once", async () => {
    const s = await billed(2);
    const input = { amount: "25", method: "CASH", expectedOutstandingCents: 5000 };
    const results = await Promise.allSettled([1, 2, 3].map(() => recordPayment(s.accountant, s.id, input)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await s.owed()).toEqual([0, 2500]);
  });

  it("doesn't get stuck when the Branch is being invoiced at the same moment", async () => {
    const s = await billed();
    for (let i = 0; i < 5; i++) await s.student(s.hodan, s.sections.hodan1);
    const { count, totalCents } = await previewInvoices(s.admin, { branchId: s.hodan, month: month() });
    await Promise.all([
      issueInvoices(s.admin, { branchId: s.hodan, month: month(), expectedCount: count, expectedTotalCents: totalCents }),
      s.pay("25"),
    ]);
    expect(await s.owed()).toEqual([0]);
  });

  it("needs a reference for mobile money and bank transfers, and never takes one twice", async () => {
    const s = await billed(3);
    await rejectsWith(s.pay("25", { method: "MOBILE_MONEY", mobileProvider: "EVC_PLUS" }), "INVALID_REFERENCE");
    await rejectsWith(s.pay("25", { method: "MOBILE_MONEY", reference: "ABC123" }), "INVALID_REFERENCE");
    await rejectsWith(s.pay("25", { method: "CHEQUE" }), "INVALID_REFERENCE");
    const evc = { method: "MOBILE_MONEY", mobileProvider: "EVC_PLUS", reference: " tx-100 " };
    const { paymentId } = await s.pay("25", evc);
    expect((await getReceipt(s.admin, paymentId))!.reference).toBe("TX-100");
    await rejectsWith(s.pay("25", evc), "REFERENCE_USED");
    await s.pay("25", { ...evc, mobileProvider: "ZAAD" }); // another provider's number

    // Reversing a mistake frees the reference, so it can be entered correctly.
    await reversePayment(s.admin, paymentId, "Wrong amount");
    await s.pay("25", evc);
  });

  it("is refused to anyone but staff who take money, at their own Branch", async () => {
    const s = await billed();
    await rejectsWith(s.pay("25", {}, s.ctx("REGISTRAR")), "FORBIDDEN");
    await expect(s.pay("25", {}, s.ctx("ACCOUNTANT", [s.wadajir]))).rejects.toThrow(new StudentError("NOT_FOUND"));
    const other = await makeFinanceSchool();
    await expect(s.pay("25", {}, other.admin)).rejects.toThrow(new StudentError("NOT_FOUND"));
    const { paymentId } = await s.pay("25");
    expect(await getReceipt(other.admin, paymentId)).toBeNull();
    expect(await getReceipt(s.ctx("ACCOUNTANT", [s.wadajir]), paymentId)).toBeNull();
  });
});

describe("part payments", () => {
  const arrange = (s: Awaited<ReturnType<typeof billed>>, from: number, until: number, ctx: Ctx = s.admin) =>
    createArrangement(ctx, s.id, { fromMonth: month(from), untilMonth: month(until), reason: "Job lost" });

  it("are refused unless an arrangement covers that invoice's month", async () => {
    const s = await billed(2);
    await rejectsWith(s.pay("10"), "PARTIAL_NOT_ALLOWED");
    await rejectsWith(s.pay("35"), "PARTIAL_NOT_ALLOWED"); // would leave the second month half paid
    await arrange(s, 1, 2); // next month onwards
    await rejectsWith(s.pay("10"), "PARTIAL_NOT_ALLOWED"); // this month still isn't covered
    const { paymentId } = await s.pay("35");
    expect(await s.owed()).toEqual([0, 1500]);
    expect((await getReceipt(s.admin, paymentId))!.allocations.map((a) => a.arrangementId !== null)).toEqual([false, true]);
  });

  it("are approved by School Administrators only, never overlap, and can be ended", async () => {
    const s = await billed(2);
    await rejectsWith(arrange(s, 0, 1, s.accountant), "FORBIDDEN");
    await rejectsWith(arrange(s, 2, 1), "INVALID_MONTHS");
    await arrange(s, 0, 1);
    await rejectsWith(arrange(s, 1, 3), "ARRANGEMENT_OVERLAPS");
    await s.pay("10");
    const [arrangement] = (await studentAccount(s.admin, s.id)).arrangements;
    await revokeArrangement(s.admin, s.id, arrangement.id);
    await rejectsWith(s.pay("5"), "PARTIAL_NOT_ALLOWED");
    await s.pay("15"); // the rest of the month in full is always fine
    expect(await s.owed()).toEqual([0, 2500]);
    await arrange(s, 1, 3); // free again
  });
});

describe("reversing a payment", () => {
  it("is for School Administrators, needs a reason, happens once, and leaves the record", async () => {
    const s = await billed();
    const { paymentId } = await s.pay("25");
    await rejectsWith(reversePayment(s.accountant, paymentId, "Mistake"), "FORBIDDEN");
    await rejectsWith(reversePayment(s.admin, paymentId, " "), "REASON_REQUIRED");
    await reversePayment(s.admin, paymentId, "Entered for the wrong child");
    expect(await s.owed()).toEqual([2500]);
    expect(await getReceipt(s.admin, paymentId)).toMatchObject({
      amountCents: 2500,
      receiptNumber: 1,
      reversalReason: "Entered for the wrong child",
    });
    await rejectsWith(reversePayment(s.admin, paymentId, "Again"), "ALREADY_REVERSED");
    const other = await makeFinanceSchool();
    await rejectsWith(reversePayment(other.admin, paymentId, "Not mine"), "NOT_FOUND");
  });
});

describe("adjusting an invoice", () => {
  it("corrects what is owed, with a reason, and never below what was paid", async () => {
    const s = await billed();
    const [{ id }] = (await studentAccount(s.admin, s.id)).invoices;
    const adjust = (amount: string, direction: "ADD" | "TAKE_OFF", reason = "Wrong class level", ctx: Ctx = s.admin) =>
      adjustInvoice(ctx, id, { amount, direction, reason });
    await rejectsWith(adjust("5", "TAKE_OFF", "x"), "REASON_REQUIRED");
    await rejectsWith(adjust("5", "TAKE_OFF", "A favour", s.accountant), "FORBIDDEN");
    await adjust("5", "TAKE_OFF");
    await adjust("2", "ADD");
    expect(await s.owed()).toEqual([2200]);
    await rejectsWith(adjust("22.01", "TAKE_OFF"), "MORE_THAN_OWED");
    await s.pay("22");
    await rejectsWith(adjust("1", "TAKE_OFF"), "MORE_THAN_OWED");
    const invoice = (await getInvoice(s.admin, id))!;
    expect([invoice.billedCents, invoice.paidCents, invoice.outstandingCents]).toEqual([2200, 2200, 0]);
    expect(invoice.lines.map((l) => l.amountCents)).toEqual([2500]); // the line itself is untouched
    expect(invoice.adjustments.map((a) => a.amountCents)).toEqual([-500, 200]);
  });
});

describe("Branch transfer", () => {
  it("is refused while the student owes anything, and allowed once it is paid", async () => {
    const s = await billed();
    const move = () => transferStudent(s.admin, s.id, { branchId: s.wadajir, sectionId: null });
    await expect(move()).rejects.toThrow(new StudentError("OWES_MONEY"));
    const { paymentId } = await s.pay("25");
    await move();

    // A reversal afterwards brings the debt back at the old Branch.
    await reversePayment(s.admin, paymentId, "Bounced transfer");
    expect((await debts(s.accountant, s.hodan)).rows.map((r) => r.studentId)).toEqual([s.id]);
    expect((await debts(s.admin, s.wadajir)).rows).toEqual([]);
  });
});

describe("reports", () => {
  it("list who owes a Branch what, with the fee payer's phone", async () => {
    const s = await billed(2);
    const second = await s.student(s.hodan, s.sections.hodan1);
    await issueAhead(s.admin, second, 1);
    const report = await debts(s.accountant, s.hodan);
    expect(report).toMatchObject({ students: 2, outstandingCents: 7500, page: 1, pages: 1 });
    expect(report.rows.map((r) => r.outstandingCents)).toEqual([5000, 2500]);
    expect(report.rows[0].phoneNumber).toMatch(/^\+25261/);
    await rejectsWith(debts(s.ctx("ACCOUNTANT", [s.wadajir]), s.hodan), "FORBIDDEN");
    const other = await makeFinanceSchool();
    expect((await debts(other.admin, s.hodan)).students).toBe(0);
  });

  it("total a day by method, and take off reversals on the day they are made", async () => {
    const s = await billed(3);
    const day = today(s.admin).toISOString().slice(0, 10);
    const cash = await s.pay("25");
    await s.pay("50", { method: "MOBILE_MONEY", mobileProvider: "SAHAL", reference: "S-1" });
    await reversePayment(s.admin, cash.paymentId, "Mistake");
    const report = await dailyCash(s.accountant, s.hodan, day);
    expect(report.received.map((p) => p.receiptNumber)).toEqual([1, 2]);
    expect(report.reversed.map((p) => p.receiptNumber)).toEqual([1]);
    expect(Object.fromEntries(report.byMethod.map((m) => [m.method, m.cents]))).toEqual({ CASH: 0, SAHAL: 5000 });
    expect(report.totalCents).toBe(5000);
    expect((await dailyCash(s.accountant, s.hodan, "2020-01-01")).totalCents).toBe(0);
  });
});

describe("what the database itself refuses", () => {
  it("won't edit, delete, or un-reverse a payment", async () => {
    const s = await billed();
    const { paymentId: id } = await s.pay("25");
    const asSchool = (work: Parameters<typeof forSchool>[1]) => forSchool(s.schoolId, work);
    await expect(asSchool((db) => db.payment.updateMany({ data: { amountCents: 1 } }))).rejects.toThrow(/permission denied/);
    await expect(asSchool((db) => db.payment.deleteMany())).rejects.toThrow(/permission denied/);
    await expect(asSchool((db) => db.paymentAllocation.deleteMany())).rejects.toThrow(/permission denied/);
    await expect(asSchool((db) => db.financialAdjustment.deleteMany())).rejects.toThrow(/permission denied/);
    await expect(platformDb().payment.deleteMany({ where: { id } })).rejects.toThrow(/permission denied/);
    await reversePayment(s.admin, id, "Mistake");
    await expect(
      asSchool((db) =>
        db.payment.updateMany({
          where: { id },
          data: { reversedOn: null, reversedAt: null, reversedById: null, reversalReason: null },
        }),
      ),
    ).rejects.toThrow(/PAYMENT_ALREADY_REVERSED/);
  });

  it("won't store a payment that isn't fully matched to invoices, or overpays one", async () => {
    const s = await billed();
    const [invoice] = (await studentAccount(s.admin, s.id)).invoices;
    const insert = (amountCents: number, allocated: number | null) =>
      forSchool(s.schoolId, async (db) => {
        const id = randomUUID();
        await db.payment.create({
          data: {
            id, branchId: s.hodan, studentId: s.id, receiptNumber: 900, amountCents, method: "CASH",
            receivedOn: new Date(), recordedById: s.admin.membershipId,
          },
        });
        if (allocated) {
          await db.paymentAllocation.create({ data: { paymentId: id, invoiceId: invoice.id, amountCents: allocated } });
        }
      });
    await expect(insert(2500, null)).rejects.toThrow(/PAYMENT_NOT_FULLY_ALLOCATED/);
    await expect(insert(2500, 1000)).rejects.toThrow(/PAYMENT_NOT_FULLY_ALLOCATED/);
    await expect(insert(9900, 9900)).rejects.toThrow(/INVOICE_BELOW_ZERO/);
    expect(await s.owed()).toEqual([2500]);
  });
});
