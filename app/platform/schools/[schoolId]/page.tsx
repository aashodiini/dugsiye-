import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { getMessages } from "@/server/i18n/locale";
import { requirePlatformAdmin } from "@/server/platform/guard";
import { getSchoolDetail } from "@/server/platform/schools";
import { formatDate, PlatformHeader, StatusBadge } from "../../platform-header";
import { RevokeInvitationButton } from "./revoke-invitation-button";
import { StatusActions } from "./status-actions";

export default function SchoolPage({ params }: PageProps<"/platform/schools/[schoolId]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col p-6">
      <Suspense fallback={null}>
        <SchoolDetail params={params} />
      </Suspense>
    </main>
  );
}

async function SchoolDetail({ params }: Pick<PageProps<"/platform/schools/[schoolId]">, "params">) {
  const identity = await requirePlatformAdmin();
  const { schoolId } = await params;
  const school = await getSchoolDetail(schoolId);
  if (!school) notFound();

  const locale = identity.preferredLocale;
  const messages = getMessages(locale);
  const t = messages.platform;
  const d = t.detail;
  const section = "rounded-xl bg-white p-5 ring-1 ring-zinc-200";

  return (
    <>
      <PlatformHeader identity={identity} messages={messages} />
      <Link href="/platform" className="mb-3 text-sm text-zinc-600 underline">← {d.back}</Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{school.name}</h1>
        <span className="font-mono text-xs text-zinc-600">{school.schoolCode}</span>
        <StatusBadge status={school.status} messages={t.status} />
        <span className="text-sm text-zinc-500">
          {format(d.created, { date: formatDate(school.createdAt, locale) })}
        </span>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <section className={section}>
          <h2 className="mb-3 font-medium">{d.branches}</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {school.branches.map((b) => (
              <li key={b.id} className="flex justify-between gap-3">
                <span>{locale === "so" ? b.nameSo : b.nameEn}</span>
                <span className="font-mono text-xs text-zinc-500">{b.code}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={section}>
          <h2 className="mb-3 font-medium">{d.administrators}</h2>
          {school.memberships.length === 0 ? (
            <p className="text-sm text-zinc-600">{d.noAdministrators}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {school.memberships.map((m) => (
                <li key={m.id} className="flex justify-between gap-3">
                  <span>{m.user.name}</span>
                  <span className="text-zinc-500">{m.user.phoneNumber}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={section}>
          <h2 className="mb-3 font-medium">{d.pendingInvitations}</h2>
          {school.invitations.length === 0 ? (
            <p className="text-sm text-zinc-600">{d.noPendingInvitations}</p>
          ) : (
            <ul className="flex flex-col gap-3 text-sm">
              {school.invitations.map((i) => (
                <li key={i.id} className="flex items-start justify-between gap-3">
                  <div>
                    <p>{i.inviteeName} · {messages.roles[i.role]}</p>
                    <p className="text-zinc-500">
                      {i.phoneNumber ?? i.email} · {format(d.expires, { date: formatDate(i.expiresAt, locale) })}
                    </p>
                  </div>
                  {school.status !== "ARCHIVED" && (
                    <RevokeInvitationButton invitationId={i.id} label={d.revoke} errors={t.errors} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={section}>
          <h2 className="mb-3 font-medium">{d.statusActions}</h2>
          {school.status === "ARCHIVED" ? (
            <p className="text-sm text-zinc-600">{d.archivedNote}</p>
          ) : (
            <StatusActions schoolId={school.id} status={school.status} messages={t} />
          )}
        </section>
      </div>

      <section className={`${section} mt-5`}>
        <h2 className="mb-3 font-medium">{d.history}</h2>
        <ol className="flex flex-col gap-2 text-sm">
          {school.history.map((h) => (
            <li key={h.id} className="flex flex-wrap justify-between gap-3">
              <span>
                {d.historyActions[h.action as keyof typeof d.historyActions] ?? h.action}
                {h.reason && <span className="text-zinc-600"> · {h.reason}</span>}
              </span>
              <span className="text-zinc-500">{formatDate(h.createdAt, locale)}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
