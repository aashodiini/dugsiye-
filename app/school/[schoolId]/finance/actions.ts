"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { Permission } from "@/modules/authorization/permissions";
import { FinanceError } from "@/modules/finance/common";
import { createFeeCategory, deleteFeeCategory, setFeePrices } from "@/modules/finance/fees";
import { addCharge, issueAhead, issueInvoices, removeCharge } from "@/modules/finance/invoices";
import {
  adjustInvoice,
  createArrangement,
  recordPayment,
  reversePayment,
  revokeArrangement,
} from "@/modules/finance/payments";
import { StudentError } from "@/modules/students/common";
import { requireSchool, type SchoolContext } from "@/server/tenant/school-context";

// Each action re-runs the full School guard with the permission it needs.

export type ActionState = { error?: string; ok?: number };

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function run(
  schoolId: string,
  permission: Permission,
  work: (ctx: SchoolContext) => Promise<unknown>,
): Promise<ActionState> {
  const ctx = await requireSchool(schoolId, permission);
  try {
    await work(ctx);
  } catch (error) {
    if (error instanceof FinanceError || error instanceof StudentError) return { error: error.code };
    throw error;
  }
  refresh();
  return { ok: Date.now() };
}

export async function createCategoryAction(schoolId: string, form: FormData) {
  return run(schoolId, "fee.manage", (ctx) =>
    createFeeCategory(ctx, {
      kind: text(form, "kind") as "MONTHLY",
      nameSo: text(form, "nameSo"),
      nameEn: text(form, "nameEn"),
    }),
  );
}

export async function deleteCategoryAction(schoolId: string, categoryId: string) {
  return run(schoolId, "fee.manage", (ctx) => deleteFeeCategory(ctx, categoryId));
}

// Fields are named price:<class level>:<fee>.
export async function setPricesAction(schoolId: string, academicYearId: string, form: FormData) {
  const prices = [...form.entries()].flatMap(([key, value]) => {
    const [prefix, classLevelId, feeCategoryId] = key.split(":");
    return prefix === "price" ? [{ classLevelId, feeCategoryId, amount: String(value) }] : [];
  });
  return run(schoolId, "fee.manage", (ctx) => setFeePrices(ctx, { academicYearId, prices }));
}

export async function issueInvoicesAction(
  schoolId: string,
  seen: { branchId: string; month: string; expectedCount: number; expectedTotalCents: number },
) {
  return run(schoolId, "invoice.create", (ctx) => issueInvoices(ctx, seen));
}

export async function addChargeAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "invoice.create", (ctx) => addCharge(ctx, studentId, text(form, "feeCategoryId")));
}

export async function removeChargeAction(schoolId: string, studentId: string, chargeId: string) {
  return run(schoolId, "invoice.create", (ctx) => removeCharge(ctx, studentId, chargeId));
}

export async function issueAheadAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "invoice.create", (ctx) => issueAhead(ctx, studentId, Number(text(form, "months"))));
}

// Opens the receipt, ready to print.
export async function recordPaymentAction(schoolId: string, studentId: string, expectedOutstandingCents: number, form: FormData) {
  let paymentId = "";
  const state = await run(schoolId, "payment.record", async (ctx) => {
    ({ paymentId } = await recordPayment(ctx, studentId, {
      amount: text(form, "amount"),
      method: text(form, "method"),
      mobileProvider: text(form, "mobileProvider"),
      reference: text(form, "reference"),
      expectedOutstandingCents,
    }));
  });
  if (paymentId) redirect(`/school/${schoolId}/finance/receipts/${paymentId}`);
  return state;
}

export async function reversePaymentAction(schoolId: string, paymentId: string, form: FormData) {
  return run(schoolId, "payment.reverse", (ctx) => reversePayment(ctx, paymentId, text(form, "reason")));
}

export async function adjustInvoiceAction(schoolId: string, invoiceId: string, form: FormData) {
  return run(schoolId, "invoice.adjust", (ctx) =>
    adjustInvoice(ctx, invoiceId, {
      amount: text(form, "amount"),
      direction: text(form, "direction") as "ADD",
      reason: text(form, "reason"),
    }),
  );
}

export async function createArrangementAction(schoolId: string, studentId: string, form: FormData) {
  return run(schoolId, "arrangement.approve", (ctx) =>
    createArrangement(ctx, studentId, {
      fromMonth: text(form, "fromMonth"),
      untilMonth: text(form, "untilMonth"),
      reason: text(form, "reason"),
    }),
  );
}

export async function revokeArrangementAction(schoolId: string, studentId: string, arrangementId: string) {
  return run(schoolId, "arrangement.approve", (ctx) => revokeArrangement(ctx, studentId, arrangementId));
}
