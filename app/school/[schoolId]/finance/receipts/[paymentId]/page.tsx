import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { invoiceNumber } from "@/modules/finance/invoices";
import { formatCents } from "@/modules/finance/money";
import { getReceipt } from "@/modules/finance/payments";
import { studentName } from "@/modules/students/students";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { PrintButton } from "../../forms";
import { ReverseForm } from "../../payment-forms";

type Props = PageProps<"/school/[schoolId]/finance/receipts/[paymentId]">;

export default function ReceiptPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Receipt params={params} />
    </Suspense>
  );
}

async function Receipt({ params }: Pick<Props, "params">) {
  const { schoolId, paymentId } = await params;
  const ctx = await requireSchool(schoolId, "finance.report.read");
  const payment = await getReceipt(ctx, paymentId);
  if (!payment) notFound();

  // The controls follow the staff member; the receipt follows the fee payer (ADR 0008).
  const staff = getMessages(ctx.identity.preferredLocale).school.finance;
  const locale = payment.feePayer?.preferredLocale ?? ctx.school.defaultLocale;
  const t = getMessages(locale).school.finance;
  const date = (d: Date, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { ...options, timeZone: "UTC" }).format(d);
  const method = [
    payment.mobileProvider ? t.providers[payment.mobileProvider] : t.methods[payment.method],
    payment.reference,
  ].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between print:hidden">
        <Link href={`/school/${schoolId}/students/${payment.studentId}`} className="text-sm text-zinc-600 underline">
          ← {studentName(payment.student)}
        </Link>
        <PrintButton label={staff.print} />
      </div>
      <article lang={locale} className="flex flex-col gap-5 rounded-xl bg-white p-8 ring-1 ring-zinc-200 print:p-0 print:ring-0">
        <header className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-lg font-semibold">{ctx.school.name}</p>
            <p className="text-sm text-zinc-600">{locale === "so" ? payment.branch.nameSo : payment.branch.nameEn}</p>
          </div>
          <div className="text-right text-sm">
            <h1 className="text-lg font-semibold">{t.receipt}</h1>
            <p className="font-mono">{invoiceNumber(payment.branch.code, payment.receiptNumber)}</p>
          </div>
        </header>
        {payment.reversedOn && (
          <p className="rounded-md bg-red-50 p-3 text-sm font-medium text-red-800 ring-1 ring-red-200">
            {t.reversedNotice} {date(payment.reversedOn)}: {payment.reversalReason}
          </p>
        )}
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 print:grid-cols-2">
          <div><dt className="text-zinc-600">{t.student}</dt><dd>{studentName(payment.student)} · {payment.student.admissionNumber}</dd></div>
          <div><dt className="text-zinc-600">{t.feePayer}</dt><dd>{payment.feePayer?.fullName ?? "—"}</dd></div>
          <div><dt className="text-zinc-600">{t.receivedOn}</dt><dd>{date(payment.receivedOn)}</dd></div>
          <div><dt className="text-zinc-600">{t.method}</dt><dd>{method}</dd></div>
        </dl>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-zinc-200 border-y border-zinc-200">
            {payment.allocations.map((a) => (
              <tr key={a.id}>
                <td className="py-2">
                  {date(a.invoice.billingMonth, { month: "long", year: "numeric" })}
                  <span className="ml-2 font-mono text-xs text-zinc-600">{invoiceNumber(payment.branch.code, a.invoice.number)}</span>
                </td>
                <td className="py-2 text-right tabular-nums">{formatCents(a.amountCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className="py-2 text-left">{t.amountReceived}</th>
              <td className="py-2 text-right tabular-nums">{formatCents(payment.amountCents)}</td>
            </tr>
          </tfoot>
        </table>
      </article>

      {ctx.can("payment.reverse") && !payment.reversedOn && (
        <section className="flex flex-col gap-2 rounded-xl bg-white p-5 ring-1 ring-zinc-200 print:hidden">
          <h2 className="font-medium">{staff.reverse}</h2>
          <p className="text-sm text-zinc-600">{staff.reverseHint}</p>
          <ReverseForm schoolId={schoolId} paymentId={payment.id} t={staff} />
        </section>
      )}
    </div>
  );
}
