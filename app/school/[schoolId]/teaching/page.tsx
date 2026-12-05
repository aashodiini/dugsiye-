import Link from "next/link";
import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { myAssignments, teachingOverview } from "@/modules/academics/assignments";
import { sectionName } from "@/modules/academics/sections";
import { currentAcademicYear, listAcademicYears } from "@/modules/academics/years";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { AssignForm } from "./assign-form";

export default function TeachingPage({ params, searchParams }: PageProps<"/school/[schoolId]/teaching">) {
  return (
    <Suspense fallback={null}>
      <Teaching params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Teaching({
  params,
  searchParams,
}: Pick<PageProps<"/school/[schoolId]/teaching">, "params" | "searchParams">) {
  const { schoolId } = await params;
  const { year } = await searchParams;
  const ctx = await requireSchool(schoolId, "academic.read");
  const locale = ctx.identity.preferredLocale;
  const messages = getMessages(locale);
  const t = messages.school.teaching;
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);

  const years = await listAcademicYears(ctx);
  const current = await currentAcademicYear(ctx);
  const selected = years.find((y) => y.id === year) ?? years.find((y) => y.id === current?.id) ?? years[0];
  if (!selected) {
    return <h1 className="text-xl font-semibold">{t.title}</h1>;
  }

  const yearPicker = (
    <nav aria-label={messages.school.sections.year} className="flex flex-wrap gap-1 text-sm">
      {years.map((y) => (
        <Link
          key={y.id}
          href={`/school/${schoolId}/teaching?year=${y.id}`}
          aria-current={y.id === selected.id ? "page" : undefined}
          className="rounded-md px-2 py-1 ring-1 ring-zinc-200 hover:bg-zinc-100 aria-[current=page]:bg-zinc-900 aria-[current=page]:text-white"
        >
          {y.name}
        </Link>
      ))}
    </nav>
  );

  // Teachers (and anyone else who can't assign) see their own classes.
  if (!ctx.can("teacher.assign")) {
    const mine = await myAssignments(ctx, selected.id);
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">{t.myClasses}</h1>
          {yearPicker}
        </div>
        {mine.length === 0 ? (
          <p className="text-sm text-zinc-600">{t.noClasses}</p>
        ) : (
          <ul className="divide-y divide-zinc-100 rounded-xl bg-white ring-1 ring-zinc-200">
            {mine.map((a) => (
              <li key={a.id} className="flex justify-between gap-3 px-4 py-2 text-sm">
                <span className="font-medium">{sectionName(a.section.classLevel, a.section.letter, locale)}</span>
                <span>{name(a.classLevelSubject.subject)}</span>
                <span className="text-zinc-500">{name(a.section.branch)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const overview = await teachingOverview(ctx, selected.id);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t.title}</h1>
        {yearPicker}
      </div>
      {overview.length === 0 && <p className="text-sm text-zinc-600">{t.needSections}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {overview.map(({ section, subjects, teachers }) => {
          const title = sectionName(section.classLevel, section.letter, locale);
          return (
            <section key={section.id} aria-label={title} className="rounded-xl bg-white p-4 ring-1 ring-zinc-200">
              <h2 className="mb-2 font-medium">
                {title} <span className="text-sm font-normal text-zinc-500">· {name(section.branch)}</span>
              </h2>
              {subjects.length === 0 ? (
                <p className="text-sm text-zinc-600">{t.noSubjects}</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-zinc-100">
                    {subjects.map(({ subject, membershipId }) => (
                      <tr key={subject.id}>
                        <th scope="row" className="w-1/3 py-1.5 pr-2 text-left font-normal">{name(subject)}</th>
                        <td className="py-1.5">
                          <AssignForm
                            schoolId={schoolId}
                            sectionId={section.id}
                            subjectId={subject.id}
                            current={membershipId}
                            teachers={teachers}
                            label={format(t.teacherFor, { subject: name(subject), section: title })}
                            t={t}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
