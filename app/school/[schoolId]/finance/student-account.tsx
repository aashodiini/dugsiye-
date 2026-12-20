import Link from "next/link";
import { listFeeCategories } from "@/modules/finance/fees";
import { invoiceNumber, studentAccount } from "@/modules/finance/invoices";
import { formatCents } from "@/modules/finance/money";
import { getMessages } from "@/server/i18n/locale";
import type { SchoolContext } from "@/server/tenant/school-context";
import { ChargeForm, IssueAheadForm, RemoveChargeButton } from "./forms";

// The finance part of a student's page: invoices, one-off fees waiting for the
// next invoice, and issuing months early. The caller has checked that this
// person may see the student; the services check the finance permissions.
export async function StudentAccount({ ctx, studentId, active }: { ctx: SchoolContext; studentId: string; active: boolean }) {
  const schoolId = ctx.school.id;
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.finance;
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  const month = (d: Date) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);

  const { invoices, waiting } = await studentAccount(ctx, studentId);
  const canBill = active && ctx.can("invoice.create");
  const oneOff = canBill ? (await listFeeCategories(ctx)).filter((c) => c.kind === "ONE_OFF") : [];
  const ids = { schoolId, studentId, t };

  return (
    <section aria-labelledby="account" className="flex flex-col gap-4 rounded-xl bg-white p-5 ring-1 ring-zinc-200">
      <h2 id="account" className="font-medium">{t.account}</h2>
      {invoices.length === 0 ? (
        <p className="text-sm text-zinc-600">{t.noInvoices}</p>
      ) : (
        <ul className="divide-y divide-zinc-100 text-sm">
          {invoices.map((i) => (
            <li key={i.id} className="flex justify-between gap-3 py-2">
              <span>
                <Link href={`/school/${schoolId}/finance/invoices/${i.id}`} className="font-medium underline">{month(i.billingMonth)}</Link>
                <span className="ml-2 font-mono text-xs text-zinc-600">{invoiceNumber(i.branch.code, i.number)}</span>
              </span>
              <span className="tabular-nums">{formatCents(i.totalCents)}</span>
            </li>
          ))}
        </ul>
      )}

      {waiting.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">{t.waiting}</h3>
          <ul className="divide-y divide-zinc-100 text-sm">
            {waiting.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span>{name(c.feeCategory)} · <span className="tabular-nums">{formatCents(c.amountCents)}</span></span>
                {canBill && <RemoveChargeButton {...ids} chargeId={c.id} />}
              </li>
            ))}
          </ul>
        </div>
      )}

      {oneOff.length > 0 && <ChargeForm {...ids} fees={oneOff.map((c) => ({ id: c.id, name: name(c) }))} />}
      {canBill && <IssueAheadForm {...ids} />}
    </section>
  );
}
