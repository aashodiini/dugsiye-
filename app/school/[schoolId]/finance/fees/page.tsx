import Link from "next/link";
import { Suspense } from "react";
import { listClassLevels } from "@/modules/academics/structure";
import { currentAcademicYear, listAcademicYears } from "@/modules/academics/years";
import { listFeeCategories, listFeePrices } from "@/modules/finance/fees";
import { centsToInput, formatCents } from "@/modules/finance/money";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { CategoryForm, DeleteCategoryButton, PriceTable } from "../forms";

type Props = PageProps<"/school/[schoolId]/finance/fees">;

export default function FeesPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Fees params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Fees({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { schoolId } = await params;
  const { year } = await searchParams;
  const ctx = await requireSchool(schoolId, "finance.report.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.finance;
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  // The fee structure is the same at every Branch, so only School-wide staff change it.
  const manage = ctx.can("fee.manage") && ctx.branchIds.length === 0;

  const years = await listAcademicYears(ctx);
  const current = await currentAcademicYear(ctx);
  const selected = years.find((y) => y.id === year) ?? years.find((y) => y.id === current?.id) ?? years[0];
  const levels = await listClassLevels(ctx);
  const categories = await listFeeCategories(ctx);
  const prices = selected ? await listFeePrices(ctx, selected.id) : [];
  const card = "flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200";
  const priced = (levelId: string, feeId: string) =>
    prices.find((p) => p.classLevelId === levelId && p.feeCategoryId === feeId)?.amountCents;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold">{t.feesTitle}</h1>

      <section aria-labelledby="fee-list" className={card}>
        <h2 id="fee-list" className="font-medium">{t.fees}</h2>
        <p className="text-sm text-zinc-600">{t.feesHint}</p>
        {categories.length === 0 ? (
          <p className="text-sm text-zinc-600">{t.noFees}</p>
        ) : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span><span className="font-medium">{name(c)}</span> <span className="text-zinc-600">· {t.kinds[c.kind]}</span></span>
                {manage && <DeleteCategoryButton schoolId={schoolId} categoryId={c.id} name={name(c)} t={t} />}
              </li>
            ))}
          </ul>
        )}
        {manage && <CategoryForm schoolId={schoolId} t={t} />}
      </section>

      <section aria-labelledby="price-table" className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="price-table" className="font-medium">{t.prices}</h2>
          <nav aria-label={t.year} className="flex flex-wrap gap-1 text-sm">
            {years.map((y) => (
              <Link
                key={y.id}
                href={`/school/${schoolId}/finance/fees?year=${y.id}`}
                aria-current={y.id === selected?.id ? "page" : undefined}
                className="rounded-md px-2 py-1 ring-1 ring-zinc-200 hover:bg-zinc-100 aria-[current=page]:bg-zinc-900 aria-[current=page]:text-white"
              >
                {y.name}
              </Link>
            ))}
          </nav>
        </div>
        <p className="text-sm text-zinc-600">{t.pricesHint}</p>
        {!selected || levels.length === 0 || categories.length === 0 ? (
          <p className="text-sm text-zinc-600">{t.needSetup}</p>
        ) : manage ? (
          <PriceTable
            key={selected.id}
            schoolId={schoolId}
            academicYearId={selected.id}
            levels={levels.map((l) => ({ id: l.id, name: name(l) }))}
            fees={categories.map((c) => ({ id: c.id, name: name(c) }))}
            prices={Object.fromEntries(prices.map((p) => [`${p.classLevelId}:${p.feeCategoryId}`, centsToInput(p.amountCents)]))}
            t={t}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr className="text-left text-zinc-600">
                  <th className="py-2 pr-4 font-medium">{t.classLevel}</th>
                  {categories.map((c) => <th key={c.id} className="px-3 py-2 text-right font-medium">{name(c)}</th>)}
                </tr>
              </thead>
              <tbody>
                {levels.map((l) => (
                  <tr key={l.id}>
                    <th scope="row" className="py-1 pr-4 text-left font-normal">{name(l)}</th>
                    {categories.map((c) => {
                      const cents = priced(l.id, c.id);
                      return <td key={c.id} className="px-3 py-1 text-right tabular-nums">{cents ? formatCents(cents) : "—"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
