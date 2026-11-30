import { Suspense } from "react";
import { listClassLevels, listSubjects } from "@/modules/academics/structure";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { ClassLevelActions, ClassLevelForm, LevelSubjectsForm, SubjectActions, SubjectForm } from "./forms";

export default function StructurePage({ params }: PageProps<"/school/[schoolId]/structure">) {
  return (
    <Suspense fallback={null}>
      <Structure params={params} />
    </Suspense>
  );
}

async function Structure({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  const ctx = await requireSchool(schoolId, "academic.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.structure;
  const manage = ctx.can("academic.manage");
  const [levels, subjects] = await Promise.all([listClassLevels(ctx), listSubjects(ctx)]);
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  const section = "rounded-xl bg-white p-5 ring-1 ring-zinc-200";

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold">{t.title}</h1>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={section}>
          <h2 className="font-medium">{t.classLevels}</h2>
          <p className="mb-3 text-sm text-zinc-600">{t.classLevelsHint}</p>
          {levels.length === 0 ? (
            <p className="mb-3 text-sm text-zinc-600">{t.noClassLevels}</p>
          ) : (
            <ol className="mb-3 flex flex-col gap-1 text-sm">
              {levels.map((level, i) => (
                <li key={level.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="mr-2 tabular-nums text-zinc-500">{i + 1}.</span>
                    {name(level)}
                  </span>
                  {manage && (
                    <ClassLevelActions
                      schoolId={schoolId}
                      classLevelId={level.id}
                      first={i === 0}
                      last={i === levels.length - 1}
                      t={t}
                    />
                  )}
                </li>
              ))}
            </ol>
          )}
          {manage && <ClassLevelForm schoolId={schoolId} t={t} />}
        </section>

        <section className={section}>
          <h2 className="mb-3 font-medium">{t.subjects}</h2>
          {subjects.length === 0 ? (
            <p className="mb-3 text-sm text-zinc-600">{t.noSubjects}</p>
          ) : (
            <ul className="mb-3 flex flex-col gap-1 text-sm">
              {subjects.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span>
                    <span className="mr-2 font-mono text-xs text-zinc-500">{s.code}</span>
                    {name(s)}
                  </span>
                  {manage && <SubjectActions schoolId={schoolId} subjectId={s.id} t={t} />}
                </li>
              ))}
            </ul>
          )}
          {manage && <SubjectForm schoolId={schoolId} t={t} />}
        </section>
      </div>

      {levels.length > 0 && subjects.length > 0 && (
        <section className={section}>
          <h2 className="font-medium">{t.subjectsPerLevel}</h2>
          {manage && <p className="mb-2 text-sm text-zinc-600">{t.subjectsPerLevelHint}</p>}
          {levels.map((level) => {
            const selected = level.subjects.map((s) => s.subjectId);
            return manage ? (
              <LevelSubjectsForm
                key={level.id}
                schoolId={schoolId}
                classLevelId={level.id}
                levelName={name(level)}
                subjects={subjects.map((s) => ({ id: s.id, code: s.code, name: name(s) }))}
                selected={selected}
                t={t}
              />
            ) : (
              <p key={level.id} className="border-t border-zinc-100 py-2 text-sm first:border-0">
                <span className="font-medium">{name(level)}:</span>{" "}
                {subjects.filter((s) => selected.includes(s.id)).map(name).join(", ") || "—"}
              </p>
            );
          })}
        </section>
      )}
    </div>
  );
}
