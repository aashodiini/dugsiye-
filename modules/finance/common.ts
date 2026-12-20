import "server-only";
import { z } from "zod";
import { todayIn } from "@/modules/academics/years";
import type { Permission } from "@/modules/authorization/permissions";
import { StudentError, type StudentCtx } from "@/modules/students/common";
import { dbErrorCode } from "@/server/database/errors";

// Shared by the finance services: errors, permission checks, and billing months.

export class FinanceError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

export type FinanceCtx = StudentCtx;

export function requirePermission(ctx: FinanceCtx, permission: Permission) {
  if (!ctx.can(permission)) throw new FinanceError("FORBIDDEN");
}

export function parse<T>(schema: z.ZodType<T>, input: unknown, code = "INVALID_INPUT"): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new FinanceError(code);
  return result.data;
}

export const uuid = z.uuid();
export const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const today = (ctx: FinanceCtx) => toDate(todayIn(ctx.school.timezone));

// Billing months are the first day of the month (CONTEXT.md: Monthly invoice).
export const monthInput = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).transform((m) => toDate(`${m}-01`));
export const monthOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
export const addMonths = (month: Date, n: number) =>
  new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + n, 1));
export const lastDayOf = (month: Date) => new Date(addMonths(month, 1).getTime() - 86_400_000);
export const monthKey = (d: Date) => d.toISOString().slice(0, 7);

// Passes errors with a code through; turns database rule violations into codes.
export function translateDbError(error: unknown, codes: { unique?: string; foreignKey?: string; exclusion?: string }): never {
  if (error instanceof FinanceError || error instanceof StudentError) throw error;
  const state = dbErrorCode(error);
  if (state === "23505" && codes.unique) throw new FinanceError(codes.unique);
  if (state === "23503" && codes.foreignKey) throw new FinanceError(codes.foreignKey);
  if (state === "23P01" && codes.exclusion) throw new FinanceError(codes.exclusion);
  throw error;
}
