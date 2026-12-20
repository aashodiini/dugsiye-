import "server-only";
import { z } from "zod";
import { forSchool } from "@/server/database/school";
import { FinanceError, parse, requirePermission, translateDbError, uuid, type FinanceCtx as Ctx } from "./common";
import { parseDollars } from "./money";

// The fee structure (CONTEXT.md): one price per class level, fee, and academic
// year, the same at every Branch, so only School-wide staff may change it.
// Changing a price affects future invoices only.

function requireManage(ctx: Ctx) {
  requirePermission(ctx, "fee.manage");
  if (ctx.branchIds.length > 0) throw new FinanceError("FORBIDDEN");
}

const name = z.string().trim().min(1).max(100);
const categoryInput = z.object({ kind: z.enum(["MONTHLY", "ONE_OFF"]), nameSo: name, nameEn: name });

export async function listFeeCategories(ctx: Ctx) {
  requirePermission(ctx, "finance.report.read");
  return forSchool(ctx.school.id, (db) =>
    db.feeCategory.findMany({ orderBy: [{ kind: "asc" }, { createdAt: "asc" }] }),
  );
}

export async function createFeeCategory(ctx: Ctx, input: z.input<typeof categoryInput>) {
  requireManage(ctx);
  const data = parse(categoryInput, input);
  try {
    return await forSchool(ctx.school.id, (db) => db.feeCategory.create({ data }));
  } catch (error) {
    translateDbError(error, { unique: "NAME_TAKEN" });
  }
}

// Refused once the fee has been priced, charged, or invoiced.
export async function deleteFeeCategory(ctx: Ctx, id: string) {
  requireManage(ctx);
  parse(uuid, id);
  try {
    const { count } = await forSchool(ctx.school.id, (db) => db.feeCategory.deleteMany({ where: { id } }));
    if (count === 0) throw new FinanceError("NOT_FOUND");
  } catch (error) {
    translateDbError(error, { foreignKey: "IN_USE" });
  }
}

export async function listFeePrices(ctx: Ctx, academicYearId: string) {
  requirePermission(ctx, "finance.report.read");
  parse(uuid, academicYearId);
  return forSchool(ctx.school.id, (db) => db.feePrice.findMany({ where: { academicYearId } }));
}

const pricesInput = z.object({
  academicYearId: uuid,
  prices: z.array(z.object({ classLevelId: uuid, feeCategoryId: uuid, amount: z.string().max(20) })).max(2000),
});

// Saves the whole table at once. An empty amount means the fee doesn't apply
// to that class level.
export async function setFeePrices(ctx: Ctx, input: z.input<typeof pricesInput>) {
  requireManage(ctx);
  const { academicYearId, prices } = parse(pricesInput, input);
  const rows = prices.map(({ amount, ...key }) => {
    if (amount.trim() === "") return { ...key, amountCents: null };
    const amountCents = parseDollars(amount);
    if (amountCents === null) throw new FinanceError("INVALID_AMOUNT");
    return { ...key, amountCents };
  });
  try {
    await forSchool(ctx.school.id, async (db) => {
      for (const { classLevelId, feeCategoryId, amountCents } of rows) {
        const key = { academicYearId, classLevelId, feeCategoryId };
        if (amountCents === null) await db.feePrice.deleteMany({ where: key });
        else {
          await db.feePrice.upsert({
            where: { academicYearId_classLevelId_feeCategoryId: key },
            create: { ...key, amountCents },
            update: { amountCents },
          });
        }
      }
    });
  } catch (error) {
    // The year, class level, or fee was deleted meanwhile, or isn't this School's.
    translateDbError(error, { foreignKey: "NOT_FOUND" });
  }
}
