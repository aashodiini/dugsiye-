import { Suspense } from "react";
import { listClosures, weeklyDaysOff } from "@/modules/academics/calendar";
import { listEnrollmentPeriods } from "@/modules/academics/enrollment-periods";
import { todayIn } from "@/modules/academics/years";
import { forSchool } from "@/server/database/school";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { ClosureForm, DaysOffForm, DeleteClosureButton, DeletePeriodButton, PeriodForm } from "./forms";

export default function CalendarPage({ params }: PageProps<"/school/[schoolId]/calendar">) {
  return (
    <Suspense fallback={null}>
      <Calendar params={params} />
    </Suspense>
  );
}

// Saturday first, the way a Somali school week reads.
const WEEK = [6, 7, 1, 2, 3, 4, 5];

async function Calendar({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  const ctx = await requireSchool(schoolId, "academic.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.closures;
  const manage = ctx.can("calendar.manage");
  const intlLocale = locale === "so" ? "so-SO" : "en-GB";
  const name = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  const day = (d: Date) => new Intl.DateTimeFormat(intlLocale, { dateStyle: "medium", timeZone: "UTC" }).format(d);

  const daysOff = await weeklyDaysOff(ctx);
  const closures = await listClosures(ctx);
  const periods = await listEnrollmentPeriods(ctx);
  const branches = manage ? await forSchool(schoolId, (db) => db.branch.findMany({ orderBy: { code: "asc" } })) : [];

  // 2024-01-01 was a Monday, ISO weekday 1.
  const weekdays = WEEK.map((d) => ({
    day: d,
    name: new Intl.DateTimeFormat(intlLocale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, d))),
  }));

  const today = new Date(`${todayIn(ctx.school.timezone)}T00:00:00.000Z`);
  const groups = [
    { title: t.upcoming, items: closures.filter((c) => c.endDate >= today) },
    { title: t.past, items: closures.filter((c) => c.endDate < today).reverse() },
  ];
  const card = "rounded-xl bg-white p-5 ring-1 ring-zinc-200";

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold">{t.title}</h1>

      <section aria-labelledby="days-off" className={card}>
        <h2 id="days-off" className="font-medium">{t.daysOff}</h2>
        <p className="mb-3 text-sm text-zinc-600">{t.daysOffHint}</p>
        {manage ? (
          <DaysOffForm schoolId={schoolId} weekdays={weekdays} daysOff={daysOff} t={t} />
        ) : (
          <p className="text-sm">
            {weekdays.filter((w) => daysOff.includes(w.day)).map((w) => w.name).join(", ") || t.none}
          </p>
        )}
      </section>

      <section aria-labelledby="periods" className={card}>
        <h2 id="periods" className="font-medium">{t.periods}</h2>
        <p className="mb-3 text-sm text-zinc-600">{t.periodsHint}</p>
        {periods.length === 0 ? (
          <p className="text-sm text-zinc-600">{t.none}</p>
        ) : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {periods.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span>
                  {day(p.startDate)} – {day(p.endDate)}
                  {p.startDate <= today && p.endDate >= today && (
                    <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{t.openNow}</span>
                  )}
                </span>
                {ctx.can("academic.manage") && <DeletePeriodButton schoolId={schoolId} periodId={p.id} t={t} />}
              </li>
            ))}
          </ul>
        )}
        {ctx.can("academic.manage") && <div className="mt-3"><PeriodForm schoolId={schoolId} t={t} /></div>}
      </section>

      {manage && (
        <ClosureForm schoolId={schoolId} branches={branches.map((b) => ({ id: b.id, name: name(b) }))} t={t} />
      )}

      {groups.map((group) => (
        <section key={group.title} aria-label={group.title} className={card}>
          <h2 className="mb-3 font-medium">{group.title}</h2>
          {group.items.length === 0 ? (
            <p className="text-sm text-zinc-600">{t.none}</p>
          ) : (
            <ul className="divide-y divide-zinc-100 text-sm">
              {group.items.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span>
                    <span className="font-medium">{name(c)}</span>
                    <span className="text-zinc-600">
                      {" · "}
                      {day(c.startDate)}
                      {c.endDate > c.startDate && ` – ${day(c.endDate)}`}
                      {" · "}
                      {c.branch ? name(c.branch) : t.wholeSchool}
                    </span>
                  </span>
                  {manage && <DeleteClosureButton schoolId={schoolId} closureId={c.id} name={name(c)} t={t} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
