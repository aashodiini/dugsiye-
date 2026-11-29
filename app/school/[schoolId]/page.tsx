import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { forSchool } from "@/server/database/school";
import { getMessages } from "@/server/i18n/locale";
import { inBranchScope, requireSchool } from "@/server/tenant/school-context";

export default function SchoolOverviewPage({ params }: PageProps<"/school/[schoolId]">) {
  return (
    <Suspense fallback={null}>
      <Overview params={params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  const ctx = await requireSchool(schoolId, "academic.read");
  const locale = ctx.identity.preferredLocale;
  const messages = getMessages(locale);
  const branches = await forSchool(schoolId, (db) => db.branch.findMany({ orderBy: { code: "asc" } }));

  return (
    <section className="grid gap-5 md:grid-cols-2">
      <div className="rounded-xl bg-white p-5 ring-1 ring-zinc-200">
        <p>{format(messages.school.yourRole, { role: messages.roles[ctx.role] })}</p>
        <p className="mt-1 text-sm text-zinc-600">
          {ctx.branchIds.length === 0
            ? messages.school.allBranches
            : format(messages.school.yourBranches, {
                branches: branches
                  .filter((b) => inBranchScope(ctx, b.id))
                  .map((b) => (locale === "so" ? b.nameSo : b.nameEn))
                  .join(", "),
              })}
        </p>
      </div>
      <div className="rounded-xl bg-white p-5 ring-1 ring-zinc-200">
        <h2 className="mb-3 font-medium">{messages.school.branches}</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {branches.map((b) => (
            <li key={b.id} className="flex justify-between gap-3">
              <span>{locale === "so" ? b.nameSo : b.nameEn}</span>
              <span className="font-mono text-xs text-zinc-500">{b.code}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
