import Link from "next/link";
import { Suspense } from "react";
import { listSections, sectionName } from "@/modules/academics/sections";
import { listClassLevels } from "@/modules/academics/structure";
import { currentAcademicYear, listAcademicYears } from "@/modules/academics/years";
import { forSchool } from "@/server/database/school";
import { getMessages } from "@/server/i18n/locale";
import { inBranchScope, requireSchool } from "@/server/tenant/school-context";
import { AddSectionButton, SectionChip } from "./buttons";

export default function SectionsPage({ params, searchParams }: PageProps<"/school/[schoolId]/sections">) {
  return (
    <Suspense fallback={null}>
      <Sections params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Sections({
  params,
  searchParams,
}: Pick<PageProps<"/school/[schoolId]/sections">, "params" | "searchParams">) {
  const { schoolId } = await params;
  const { year } = await searchParams;
  const ctx = await requireSchool(schoolId, "academic.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.sections;
  const manage = ctx.can("academic.manage");

  const [years, current, levels, allBranches] = await Promise.all([
    listAcademicYears(ctx),
    currentAcademicYear(ctx),
    listClassLevels(ctx),
    forSchool(schoolId, (db) => db.branch.findMany({ orderBy: { code: "asc" } })),
  ]);
  const branches = allBranches.filter((b) => inBranchScope(ctx, b.id));
  // The year in the address, else the current year, else the newest.
  const selected = years.find((y) => y.id === year) ?? years.find((y) => y.id === current?.id) ?? years[0];

  if (!selected) return <Notice title={t.title} text={t.needYear} />;
  if (levels.length === 0) return <Notice title={t.title} text={t.needLevels} />;
  const sections = await listSections(ctx, selected.id);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t.title}</h1>
        <nav aria-label={t.year} className="flex flex-wrap gap-1 text-sm">
          {years.map((y) => (
            <Link
              key={y.id}
              href={`/school/${schoolId}/sections?year=${y.id}`}
              aria-current={y.id === selected.id ? "page" : undefined}
              className="rounded-md px-2 py-1 ring-1 ring-zinc-200 hover:bg-zinc-100 aria-[current=page]:bg-zinc-900 aria-[current=page]:text-white"
            >
              {y.name}
            </Link>
          ))}
        </nav>
      </div>

      {branches.map((branch) => (
        <section key={branch.id} aria-label={locale === "so" ? branch.nameSo : branch.nameEn}
          className="rounded-xl bg-white p-5 ring-1 ring-zinc-200">
          <h2 className="mb-3 font-medium">{locale === "so" ? branch.nameSo : branch.nameEn}</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-zinc-100">
              {levels.map((level) => {
                const here = sections.filter((s) => s.branchId === branch.id && s.classLevelId === level.id);
                return (
                  <tr key={level.id}>
                    <th scope="row" className="w-40 py-2 pr-3 text-left font-normal text-zinc-600">
                      {locale === "so" ? level.nameSo : level.nameEn}
                    </th>
                    <td className="py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {here.length === 0 && !manage && <span className="text-zinc-400">{t.none}</span>}
                        {here.map((s) => (
                          <SectionChip key={s.id} schoolId={schoolId} sectionId={s.id} manage={manage} t={t}
                            name={sectionName(level, s.letter, locale)} />
                        ))}
                        {manage && (
                          <AddSectionButton schoolId={schoolId} branchId={branch.id} academicYearId={selected.id}
                            classLevelId={level.id} t={t} />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-zinc-600">{text}</p>
    </div>
  );
}
