import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getInvoice, invoiceNumber } from "@/modules/finance/invoices";
import { formatCents } from "@/modules/finance/money";
import { studentName } from "@/modules/students/students";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { PrintButton } from "../../forms";
import { AdjustForm } from "../../payment-forms";

type Props = PageProps<"/school/[schoolId]/finance/invoices/[invoiceId]">;

export default function InvoicePage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Invoice params={params} />
    </Suspense>
  );
}

async function Invoice({ params }: Pick<Props, "params">) {
  const { schoolId, invoiceId } = await params;
  const ctx = await requireSchool(schoolId, "finance.report.read");
  const invoice = await getInvoice(ctx, invoiceId);
  if (!invoice) notFound();

  // The buttons follow the staff member; the document follows the fee payer (ADR 0008).
  const staff = getMessages(ctx.identity.preferredLocale).school.finance;
  const locale = invoice.feePayer?.preferredLocale ?? ctx.school.defaultLocale;
  const t = getMessages(locale).school.finance;
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  const date = (d: Date, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { ...options, timeZone: "UTC" }).format(d);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between print:hidden">
        <Link href={`/school/${schoolId}/students/${invoice.studentId}`} className="text-sm text-zinc-600 underline">
          ← {studentName(invoice.student)}
        </Link>
        <PrintButton label={staff.print} />
      </div>
      <article lang={locale} className="flex flex-col gap-5 rounded-xl bg-white p-8 ring-1 ring-zinc-200 print:p-0 print:ring-0">
        <header className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-lg font-semibold">{ctx.school.name}</p>
            <p className="text-sm text-zinc-600">{name(invoice.branch)}</p>
          </div>
          <div className="text-right text-sm">
            <h1 className="text-lg font-semibold">{t.invoice}</h1>
            <p className="font-mono">{invoiceNumber(invoice.branch.code, invoice.number)}</p>
          </div>
        </header>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3 print:grid-cols-3">
          <div><dt className="text-zinc-600">{t.student}</dt><dd>{studentName(invoice.student)} · {invoice.student.admissionNumber}</dd></div>
          <div><dt className="text-zinc-600">{t.feePayer}</dt><dd>{invoice.feePayer?.fullName ?? "—"}</dd></div>
          <div><dt className="text-zinc-600">{t.month}</dt><dd>{date(invoice.billingMonth, { month: "long", year: "numeric" })}</dd></div>
          <div><dt className="text-zinc-600">{t.issuedOn}</dt><dd>{date(invoice.issuedOn)}</dd></div>
          <div><dt className="text-zinc-600">{t.dueOn}</dt><dd>{date(invoice.dueOn)}</dd></div>
        </dl>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-zinc-200 border-y border-zinc-200">
            {invoice.lines.map((line) => (
              <tr key={line.id}>
                <td className="py-2">{name(line)}</td>
                <td className="py-2 text-right tabular-nums">{formatCents(line.amountCents)}</td>
              </tr>
            ))}
            {invoice.adjustments.map((a) => (
              <tr key={a.id}>
                <td className="py-2">{t.correction}: {a.reason}</td>
                <td className="py-2 text-right tabular-nums">{formatCents(a.amountCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className="py-2 text-left">{t.total}</th>
              <td className="py-2 text-right tabular-nums">{formatCents(invoice.billedCents)}</td>
            </tr>
            {invoice.paidCents > 0 && (
              <>
                <tr>
                  <th scope="row" className="py-1 text-left font-normal">{t.paid}</th>
                  <td className="py-1 text-right tabular-nums">{formatCents(invoice.paidCents)}</td>
                </tr>
                <tr className="font-semibold">
                  <th scope="row" className="py-1 text-left">{t.remaining}</th>
                  <td className="py-1 text-right tabular-nums">{formatCents(invoice.outstandingCents)}</td>
                </tr>
              </>
            )}
          </tfoot>
        </table>
      </article>

      {ctx.can("invoice.adjust") && (
        <section className="flex flex-col gap-2 rounded-xl bg-white p-5 ring-1 ring-zinc-200 print:hidden">
          <h2 className="font-medium">{staff.adjust}</h2>
          <p className="text-sm text-zinc-600">{staff.adjustHint}</p>
          <AdjustForm schoolId={schoolId} invoiceId={invoice.id} t={staff} />
        </section>
      )}
    </div>
  );
}
