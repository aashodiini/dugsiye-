import Link from "next/link";
import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { formatCents } from "@/modules/finance/money";
import { debts } from "@/modules/finance/reports";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { branchOptions } from "../../students/options";

type Props = PageProps<"/school/[schoolId]/finance/debts">;

export default function DebtsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Debts params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Debts({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { schoolId } = await params;
  const query = await searchParams;
  const ctx = await requireSchool(schoolId, "finance.report.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.finance;
  const branches = await branchOptions(ctx);
  const branch = branches.find((b) => b.id === query.branchId) ?? branches[0];
  if (!branch) return <h1 className="text-xl font-semibold">{t.debtsTitle}</h1>;

  const report = await debts(ctx, branch.id, Number(query.page ?? 1));
  const month = (d: Date) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  const pageHref = (n: number) =>
    `/school/${schoolId}/finance/debts?${new URLSearchParams({ branchId: branch.id, page: String(n) })}`;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold">{t.debtsTitle}</h1>
      {branches.length > 1 && (
        <form className="flex flex-wrap gap-2 print:hidden">
          <select name="branchId" defaultValue={branch.id} aria-label={t.branch} className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm">
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button className="rounded-md px-3 py-2 text-sm ring-1 ring-zinc-300 hover:bg-zinc-100">{t.show}</button>
        </form>
      )}
      <p className="text-sm">
        {format(t.debtsSummary, {
          branch: branch.name,
          count: String(report.students),
          total: formatCents(report.outstandingCents),
          overdue: formatCents(report.overdueCents),
        })}
      </p>
      {report.rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-zinc-200">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-600">
              <tr>
                <th className="px-4 py-2 font-medium">{t.student}</th>
                <th className="px-4 py-2 font-medium">{t.feePayer}</th>
                <th className="px-4 py-2 font-medium">{t.since}</th>
                <th className="px-4 py-2 text-right font-medium">{t.overdue}</th>
                <th className="px-4 py-2 text-right font-medium">{t.total}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {report.rows.map((r) => (
                <tr key={r.studentId} className="hover:bg-zinc-50">
                  <td className="px-4 py-2">
                    <Link href={`/school/${schoolId}/students/${r.studentId}`} className="font-medium underline">{r.name}</Link>
                    <span className="ml-2 font-mono text-xs text-zinc-600">{r.admissionNumber}</span>
                  </td>
                  <td className="px-4 py-2">
                    {r.feePayer}{" "}
                    {r.phoneNumber && <a href={`tel:${r.phoneNumber}`} className="text-zinc-600 underline">{r.phoneNumber}</a>}
                  </td>
                  <td className="px-4 py-2">{month(r.oldestMonth)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-amber-800">{r.overdueCents > 0 ? formatCents(r.overdueCents) : "—"}</td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums">{formatCents(r.outstandingCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {report.pages > 1 && (
        <nav aria-label={t.pages} className="flex items-center gap-3 text-sm">
          {report.page > 1 && <Link href={pageHref(report.page - 1)} className="underline">←</Link>}
          <span className="tabular-nums text-zinc-600">{report.page} / {report.pages}</span>
          {report.page < report.pages && <Link href={pageHref(report.page + 1)} className="underline">→</Link>}
        </nav>
      )}
    </div>
  );
}
