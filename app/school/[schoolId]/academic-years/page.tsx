import { Suspense } from "react";
import { currentAcademicYear, listAcademicYears } from "@/modules/academics/years";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { DeleteButton, TermForm, YearForm } from "./forms";

export default function AcademicYearsPage({ params }: PageProps<"/school/[schoolId]/academic-years">) {
  return (
    <Suspense fallback={null}>
      <AcademicYears params={params} />
    </Suspense>
  );
}

const day = (d: Date, locale: "so" | "en") =>
  new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(d);

async function AcademicYears({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  const ctx = await requireSchool(schoolId, "academic.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.years;
  const manage = ctx.can("academic.manage");
  const [years, current] = await Promise.all([listAcademicYears(ctx), currentAcademicYear(ctx)]);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold">{t.title}</h1>
      {manage && <YearForm schoolId={schoolId} messages={t} />}
      {years.length === 0 && <p className="text-sm text-zinc-600">{t.none}</p>}
      {years.map((year) => (
        <section key={year.id} className="rounded-xl bg-white p-5 ring-1 ring-zinc-200">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-medium">{year.name}</h2>
              {current?.id === year.id && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                  {t.current}
                </span>
              )}
              <span className="text-sm text-zinc-600">
                {day(year.startDate, locale)} – {day(year.endDate, locale)}
              </span>
            </div>
            {manage && (
              <DeleteButton schoolId={schoolId} kind="year" id={year.id} messages={t} />
            )}
          </div>
          <h3 className="mb-2 text-sm font-medium text-zinc-700">{t.terms}</h3>
          {year.terms.length === 0 ? (
            <p className="text-sm text-zinc-600">{t.noTerms}</p>
          ) : (
            <ul className="mb-3 flex flex-col gap-1 text-sm">
              {year.terms.map((term) => (
                <li key={term.id} className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    {locale === "so" ? term.nameSo : term.nameEn}
                    <span className="text-zinc-500"> · {day(term.startDate, locale)} – {day(term.endDate, locale)}</span>
                  </span>
                  {manage && <DeleteButton schoolId={schoolId} kind="term" id={term.id} messages={t} />}
                </li>
              ))}
            </ul>
          )}
          {manage && <TermForm schoolId={schoolId} academicYearId={year.id} messages={t} />}
        </section>
      ))}
    </div>
  );
}
