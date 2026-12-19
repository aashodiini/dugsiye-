import Link from "next/link";
import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { sectionName } from "@/modules/academics/sections";
import { listStudents, studentName } from "@/modules/students/students";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { branchOptions } from "./options";

type Props = PageProps<"/school/[schoolId]/students">;

export default function StudentsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Students params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const STATUSES = ["ACTIVE", "WITHDRAWN", "GRADUATED"] as const;

async function Students({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { schoolId } = await params;
  const query = await searchParams;
  const one = (key: string) => (typeof query[key] === "string" ? query[key] : undefined);
  const filters = { search: one("search"), branchId: one("branchId") || undefined, status: one("status") };

  const ctx = await requireSchool(schoolId, "student.read");
  const locale = ctx.identity.preferredLocale;
  const t = getMessages(locale).school.students;
  const branches = await branchOptions(ctx);
  const { students, total, page, pages } = await listStudents(ctx, { ...filters, page: one("page") });

  const pageHref = (n: number) => {
    const search = new URLSearchParams({ page: String(n) });
    for (const [key, value] of Object.entries(filters)) if (value) search.set(key, value);
    return `/school/${schoolId}/students?${search}`;
  };
  const field = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t.title}</h1>
        {ctx.can("student.create") && (
          <Link
            href={`/school/${schoolId}/students/new`}
            className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700"
          >
            {t.register}
          </Link>
        )}
      </div>

      <form role="search" className="flex flex-wrap gap-2">
        <input type="search" name="search" defaultValue={filters.search} aria-label={t.search} placeholder={t.searchHint}
          className={`${field} min-w-64 flex-1`} />
        {branches.length > 1 && (
          <select name="branchId" defaultValue={filters.branchId ?? ""} aria-label={t.branch} className={field}>
            <option value="">{t.allBranches}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <select name="status" defaultValue={filters.status ?? "ACTIVE"} aria-label={t.status} className={field}>
          {STATUSES.map((s) => <option key={s} value={s}>{t.statuses[s]}</option>)}
        </select>
        <button className="rounded-md px-3 py-2 text-sm ring-1 ring-zinc-300 hover:bg-zinc-100">{t.search}</button>
      </form>

      <p className="text-sm text-zinc-600">{format(t.count, { count: String(total) })}</p>
      {students.length > 0 && (
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-zinc-200">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-600">
              <tr>
                <th className="px-4 py-2 font-medium">{t.admissionNumber}</th>
                <th className="px-4 py-2 font-medium">{t.name}</th>
                <th className="px-4 py-2 font-medium">{t.section}</th>
                <th className="px-4 py-2 font-medium">{t.branch}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-2 font-mono text-xs">{s.admissionNumber}</td>
                  <td className="px-4 py-2">
                    <Link href={`/school/${schoolId}/students/${s.id}`} className="font-medium underline-offset-2 hover:underline">
                      {studentName(s)}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    {s.enrollments[0]
                      ? sectionName(s.enrollments[0].section.classLevel, s.enrollments[0].section.letter, locale)
                      : "—"}
                  </td>
                  <td className="px-4 py-2 text-zinc-600">{locale === "so" ? s.branch.nameSo : s.branch.nameEn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label={t.pages} className="flex items-center gap-3 text-sm">
          {page > 1 && <Link href={pageHref(page - 1)} className="underline">← {t.previous}</Link>}
          <span className="tabular-nums text-zinc-600">{page} / {pages}</span>
          {page < pages && <Link href={pageHref(page + 1)} className="underline">{t.next} →</Link>}
        </nav>
      )}
    </div>
  );
}
