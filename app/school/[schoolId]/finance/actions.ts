"use server";

import { refresh } from "next/cache";
import type { Permission } from "@/modules/authorization/permissions";
import { FinanceError } from "@/modules/finance/common";
import { createFeeCategory, deleteFeeCategory, setFeePrices } from "@/modules/finance/fees";
import { addCharge, issueAhead, issueInvoices, removeCharge } from "@/modules/finance/invoices";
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
