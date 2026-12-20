import Link from "next/link";
import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { listAcademicYears } from "@/modules/academics/years";
import { addMonths, monthKey, monthOf, today } from "@/modules/finance/common";
import { invoiceNumber, listInvoices, previewInvoices } from "@/modules/finance/invoices";
import { formatCents } from "@/modules/finance/money";
import { studentName } from "@/modules/students/students";
import { forSchool } from "@/server/database/school";
import { getMessages } from "@/server/i18n/locale";
import { inBranchScope, requireSchool } from "@/server/tenant/school-context";
import { IssueButton } from "../forms";

type Props = PageProps<"/school/[schoolId]/finance/invoices">;

export default function InvoicesPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Invoices params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Invoices({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { schoolId } = await params;
  const query = await searchParams;
  const ctx = await requireSchool(schoolId, "finance.report.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.finance;
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  const monthName = (d: Date) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);

  const branches = (await forSchool(schoolId, (db) => db.branch.findMany({ orderBy: { code: "asc" } }))).filter((b) =>
    inBranchScope(ctx, b.id),
  );
  const branch = branches.find((b) => b.id === query.branchId) ?? branches[0];

  // Every month of every academic year, newest first, up to next month.
  const next = addMonths(monthOf(today(ctx)), 1);
  const months = new Map<string, Date>();
  for (const year of await listAcademicYears(ctx)) {
    for (let m = monthOf(year.startDate); m <= year.endDate && m <= next; m = addMonths(m, 1)) months.set(monthKey(m), m);
  }
  const options = [...months.values()].sort((a, b) => b.getTime() - a.getTime());
  const thisMonth = monthKey(monthOf(today(ctx)));
  const month = options.find((m) => monthKey(m) === query.month) ?? options.find((m) => monthKey(m) === thisMonth) ?? options[0];

  if (!branch || !month) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold">{t.invoicesTitle}</h1>
        <p className="text-sm text-zinc-600">{t.needSetup}</p>
      </div>
    );
  }

  const selection = { branchId: branch.id, month: monthKey(month) };
  const preview = ctx.can("invoice.create") ? await previewInvoices(ctx, selection) : null;
  const { invoices, count, page, pages } = await listInvoices(ctx, {
    ...selection,
    page: typeof query.page === "string" ? query.page : undefined,
  });
  const pageHref = (n: number) =>
    `/school/${schoolId}/finance/invoices?${new URLSearchParams({ ...selection, page: String(n) })}`;
  const field = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold">{t.invoicesTitle}</h1>
      <form className="flex flex-wrap gap-2">
        <select name="branchId" defaultValue={branch.id} aria-label={t.branch} className={field}>
          {branches.map((b) => <option key={b.id} value={b.id}>{name(b)}</option>)}
        </select>
        <select name="month" defaultValue={selection.month} aria-label={t.month} className={field}>
          {options.map((m) => <option key={monthKey(m)} value={monthKey(m)}>{monthName(m)}</option>)}
        </select>
        <button className="rounded-md px-3 py-2 text-sm ring-1 ring-zinc-300 hover:bg-zinc-100">{t.show}</button>
      </form>

      {preview && (
        <section aria-labelledby="to-issue" className="flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200">
          <h2 id="to-issue" className="font-medium">{t.toIssue}</h2>
          {preview.missingPrices.length > 0 ? (
            <p className="text-sm text-amber-800">
              {format(t.missingPrices, { levels: preview.missingPrices.map(name).join(", ") })}{" "}
              <Link href={`/school/${schoolId}/finance/fees`} className="underline">{t.feesTitle}</Link>
            </p>
          ) : preview.count === 0 ? (
            <p className="text-sm text-zinc-600">{t.nothingToIssue}</p>
          ) : (
            <>
              <p className="text-sm">
                {format(t.preview, { count: String(preview.count), total: formatCents(preview.totalCents), month: monthName(month) })}
              </p>
              <IssueButton
                key={`${selection.branchId}${selection.month}`}
                schoolId={schoolId}
                seen={{ ...selection, expectedCount: preview.count, expectedTotalCents: preview.totalCents }}
                monthName={monthName(month)}
                t={t}
              />
            </>
          )}
        </section>
      )}

      <section aria-labelledby="issued" className="flex flex-col gap-3">
        <h2 id="issued" className="font-medium">{format(t.issuedCount, { count: String(count) })}</h2>
        {invoices.length > 0 && (
          <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-zinc-200">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-600">
                <tr>
                  <th className="px-4 py-2 font-medium">{t.number}</th>
                  <th className="px-4 py-2 font-medium">{t.student}</th>
                  <th className="px-4 py-2 text-right font-medium">{t.total}</th>
                  <th className="px-4 py-2 text-right font-medium">{t.remaining}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {invoices.map((i) => (
                  <tr key={i.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-2 font-mono text-xs">
                      <Link href={`/school/${schoolId}/finance/invoices/${i.id}`} className="underline">
                        {invoiceNumber(branch.code, i.number)}
                      </Link>
                    </td>
                    <td className="px-4 py-2">{studentName(i.student)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatCents(i.billedCents)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {i.outstandingCents === 0 ? t.paid : formatCents(i.outstandingCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav aria-label={t.pages} className="flex items-center gap-3 text-sm">
            {page > 1 && <Link href={pageHref(page - 1)} className="underline">←</Link>}
            <span className="tabular-nums text-zinc-600">{page} / {pages}</span>
            {page < pages && <Link href={pageHref(page + 1)} className="underline">→</Link>}
          </nav>
        )}
      </section>
    </div>
  );
}
