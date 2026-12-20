import Link from "next/link";
import { format } from "@/i18n/locales";
import { listAcademicYears } from "@/modules/academics/years";
import { addMonths, monthKey, monthOf, today } from "@/modules/finance/common";
import { listFeeCategories } from "@/modules/finance/fees";
import { invoiceNumber, studentAccount } from "@/modules/finance/invoices";
import { centsToInput, formatCents } from "@/modules/finance/money";
import { getMessages } from "@/server/i18n/locale";
import type { SchoolContext } from "@/server/tenant/school-context";
import { ChargeForm, IssueAheadForm, RemoveChargeButton } from "./forms";
import { ArrangementForm, PaymentForm, RevokeArrangementButton } from "./payment-forms";

// The finance part of a student's page: what they owe, taking a payment,
// receipts, one-off fees, paying ahead, and payment arrangements. The caller
// has checked that this person may see the student; the services check the
// finance permissions.
export async function StudentAccount({ ctx, studentId, active }: { ctx: SchoolContext; studentId: string; active: boolean }) {
  const schoolId = ctx.school.id;
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.finance;
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  const date = (d: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { ...options, timeZone: "UTC" }).format(d);
  const month = (d: Date) => date(d, { month: "long", year: "numeric" });

  const { invoices, payments, arrangements, waiting } = await studentAccount(ctx, studentId);
  const owed = invoices.reduce((sum, i) => sum + i.outstandingCents, 0);
  const canBill = active && ctx.can("invoice.create");
  const oneOff = canBill ? (await listFeeCategories(ctx)).filter((c) => c.kind === "ONE_OFF") : [];
  const ids = { schoolId, studentId, t };

  // An arrangement runs to the end of the current term unless changed.
  const now = today(ctx);
  const canArrange = active && ctx.can("arrangement.approve");
  const terms = canArrange ? (await listAcademicYears(ctx)).flatMap((y) => y.terms) : [];
  const term = terms.find((x) => x.startDate <= now && x.endDate >= now);
  // From the oldest month still owed, so it can cover debts the family already has.
  const oldestOwed = invoices.filter((i) => i.outstandingCents > 0).at(-1)?.billingMonth;
  const firstMonth = oldestOwed && oldestOwed < now ? oldestOwed : monthOf(now);
  const months: { id: string; name: string }[] = [];
  for (let m = firstMonth; m < addMonths(monthOf(now), 12); m = addMonths(m, 1)) months.push({ id: monthKey(m), name: month(m) });
  const subheading = "mb-1 text-sm font-medium";

  return (
    <section aria-labelledby="account" className="flex flex-col gap-5 rounded-xl bg-white p-5 ring-1 ring-zinc-200">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="account" className="font-medium">{t.account}</h2>
        <p className={owed > 0 ? "font-semibold text-amber-800" : "text-sm text-emerald-700"}>
          {owed > 0 ? format(t.owes, { total: formatCents(owed) }) : t.owesNothing}
        </p>
      </div>

      {owed > 0 && ctx.can("payment.record") && (
        <PaymentForm key={owed} {...ids} owedCents={owed} owedText={centsToInput(owed)} />
      )}

      {invoices.length === 0 ? (
        <p className="text-sm text-zinc-600">{t.noInvoices}</p>
      ) : (
        <div>
          <h3 className={subheading}>{t.invoicesTitle}</h3>
          <ul className="divide-y divide-zinc-100 text-sm">
            {invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-3 py-2">
                <span>
                  <Link href={`/school/${schoolId}/finance/invoices/${i.id}`} className="font-medium underline">{month(i.billingMonth)}</Link>
                  <span className="ml-2 font-mono text-xs text-zinc-600">{invoiceNumber(i.branch.code, i.number)}</span>
                </span>
                <span className="tabular-nums">
                  {formatCents(i.billedCents)} ·{" "}
                  {i.outstandingCents === 0 ? t.paid : format(t.stillOwed, { total: formatCents(i.outstandingCents) })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {payments.length > 0 && (
        <div>
          <h3 className={subheading}>{t.payments}</h3>
          <ul className="divide-y divide-zinc-100 text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-3 py-2">
                <span>
                  <Link href={`/school/${schoolId}/finance/receipts/${p.id}`} className="font-medium underline">
                    {format(t.receiptNumber, { number: invoiceNumber(p.branch.code, p.receiptNumber) })}
                  </Link>
                  <span className="text-zinc-600">
                    {" · "}{date(p.receivedOn, { dateStyle: "medium" })}{" · "}
                    {p.mobileProvider ? t.providers[p.mobileProvider] : t.methods[p.method]}
                  </span>
                </span>
                <span className="tabular-nums">
                  {p.reversedOn ? <><s>{formatCents(p.amountCents)}</s> <span className="text-red-700">{t.reversed}</span></> : formatCents(p.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {waiting.length > 0 && (
        <div>
          <h3 className={subheading}>{t.waiting}</h3>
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

      {(arrangements.length > 0 || canArrange) && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t.arrangements}</h3>
          <p className="text-sm text-zinc-600">{t.arrangementsHint}</p>
          {arrangements.length > 0 && (
            <ul className="divide-y divide-zinc-100 text-sm">
              {arrangements.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span>{month(a.fromMonth)} – {month(a.untilMonth)} <span className="text-zinc-600">· {a.reason}</span></span>
                  {canArrange && <RevokeArrangementButton {...ids} arrangementId={a.id} />}
                </li>
              ))}
            </ul>
          )}
          {canArrange && (
            <ArrangementForm {...ids} months={months} defaultUntil={monthKey(term?.endDate ?? now)} />
          )}
        </div>
      )}
    </section>
  );
}
