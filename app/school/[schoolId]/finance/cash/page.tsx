import Link from "next/link";
import { Suspense } from "react";
import { todayIn } from "@/modules/academics/years";
import { invoiceNumber } from "@/modules/finance/invoices";
import { formatCents } from "@/modules/finance/money";
import { dailyCash } from "@/modules/finance/reports";
import { studentName } from "@/modules/students/students";
import { forSchool } from "@/server/database/school";
import { getMessages } from "@/server/i18n/locale";
import { inBranchScope, requireSchool } from "@/server/tenant/school-context";
import { PrintButton } from "../forms";

type Props = PageProps<"/school/[schoolId]/finance/cash">;

export default function CashPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Cash params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Cash({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { schoolId } = await params;
  const query = await searchParams;
  const ctx = await requireSchool(schoolId, "finance.report.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.finance;
  const name = (b: { nameSo: string; nameEn: string }) => (locale === "so" ? b.nameSo : b.nameEn);
  const branches = (await forSchool(schoolId, (db) => db.branch.findMany({ orderBy: { code: "asc" } }))).filter((b) =>
    inBranchScope(ctx, b.id),
  );
  const branch = branches.find((b) => b.id === query.branchId) ?? branches[0];
  if (!branch) return <h1 className="text-xl font-semibold">{t.cashTitle}</h1>;

  const now = todayIn(ctx.school.timezone);
  const asked = typeof query.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.day) ? query.day : now;
  const day = Number.isNaN(Date.parse(asked)) ? now : asked;
  const { received, reversed, byMethod, totalCents } = await dailyCash(ctx, branch.id, day);
  const methodName = (m: string) =>
    m in t.providers ? t.providers[m as keyof typeof t.providers] : t.methods[m as keyof typeof t.methods];
  const field = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

  const list = (rows: typeof received, sign: "" | "−") => (
    <table className="w-full text-sm">
      <tbody className="divide-y divide-zinc-100">
        {rows.map((p) => (
          <tr key={p.id}>
            <td className="py-2 font-mono text-xs">
              <Link href={`/school/${schoolId}/finance/receipts/${p.id}`} className="underline">
                {invoiceNumber(branch.code, p.receiptNumber)}
              </Link>
            </td>
            <td className="py-2">{studentName(p.student)}</td>
            <td className="py-2 text-zinc-600">{[methodName(p.mobileProvider ?? p.method), p.reference].filter(Boolean).join(" · ")}</td>
            <td className="py-2 text-right tabular-nums">{sign}{formatCents(p.amountCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const card = "flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t.cashTitle} · {name(branch)} · {day}</h1>
        <PrintButton label={t.print} />
      </div>
      <form className="flex flex-wrap gap-2 print:hidden">
        <select name="branchId" defaultValue={branch.id} aria-label={t.branch} className={field}>
          {branches.map((b) => <option key={b.id} value={b.id}>{name(b)}</option>)}
        </select>
        <input type="date" name="day" defaultValue={day} max={now} aria-label={t.day} className={field} />
        <button className="rounded-md px-3 py-2 text-sm ring-1 ring-zinc-300 hover:bg-zinc-100">{t.show}</button>
      </form>

      <section aria-labelledby="totals" className={card}>
        <h2 id="totals" className="font-medium">{t.dayTotal}: {formatCents(totalCents)}</h2>
        <ul className="text-sm">
          {byMethod.map((m) => (
            <li key={m.method} className="flex justify-between py-1">
              <span>{methodName(m.method)}</span>
              <span className="tabular-nums">{formatCents(m.cents)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="received" className={card}>
        <h2 id="received" className="font-medium">{t.payments}</h2>
        {received.length === 0 ? <p className="text-sm text-zinc-600">{t.noPayments}</p> : list(received, "")}
      </section>
      {reversed.length > 0 && (
        <section aria-labelledby="reversed" className={card}>
          <h2 id="reversed" className="font-medium">{t.reversedToday}</h2>
          {list(reversed, "−")}
        </section>
      )}
    </div>
  );
}
