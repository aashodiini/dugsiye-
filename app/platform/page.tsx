import Link from "next/link";
import { Suspense } from "react";
import { getMessages } from "@/server/i18n/locale";
import { requirePlatformAdmin } from "@/server/platform/guard";
import { listSchools } from "@/server/platform/schools";
import { PlatformHeader, StatusBadge } from "./platform-header";

export default function PlatformHome() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col p-6">
      <Suspense fallback={null}>
        <SchoolList />
      </Suspense>
    </main>
  );
}

async function SchoolList() {
  const identity = await requirePlatformAdmin();
  const messages = getMessages(identity.preferredLocale);
  const t = messages.platform;
  const schools = await listSchools();

  return (
    <>
      <PlatformHeader identity={identity} messages={messages} />
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t.schools}</h1>
        <Link
          href="/platform/schools/new"
          className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700"
        >
          {t.newSchool}
        </Link>
      </div>
      {schools.length === 0 ? (
        <p className="text-sm text-zinc-600">{t.noSchools}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-zinc-200">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-600">
              <tr>
                <th className="px-4 py-2 font-medium">{t.colName}</th>
                <th className="px-4 py-2 font-medium">{t.colCode}</th>
                <th className="px-4 py-2 font-medium">{t.colStatus}</th>
                <th className="px-4 py-2 text-right font-medium">{t.colBranches}</th>
                <th className="px-4 py-2 text-right font-medium">{t.colStaff}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {schools.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-2">
                    <Link href={`/platform/schools/${s.id}`} className="font-medium underline-offset-2 hover:underline">
                      {s.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">{s.schoolCode}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={s.status} messages={t.status} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{s._count.branches}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{s._count.memberships}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
