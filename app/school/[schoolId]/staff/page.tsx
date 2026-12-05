import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { listInvitations, listStaff } from "@/modules/staff/staff";
import { forSchool } from "@/server/database/school";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { EmployeeNumberForm, InviteForm, RevokeButton, StatusButton } from "./forms";

export default function StaffPage({ params }: PageProps<"/school/[schoolId]/staff">) {
  return (
    <Suspense fallback={null}>
      <Staff params={params} />
    </Suspense>
  );
}

const STATUS_STYLE = {
  ACTIVE: "bg-emerald-100 text-emerald-800",
  SUSPENDED: "bg-amber-100 text-amber-900",
  REVOKED: "bg-zinc-200 text-zinc-700",
} as const;

async function Staff({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  const ctx = await requireSchool(schoolId, "user.read");
  const locale = ctx.identity.preferredLocale;
  const messages = getMessages(locale);
  const t = messages.school.staff;
  const canInvite = ctx.can("user.invite");
  const canSuspend = ctx.can("user.deactivate");

  const staff = await listStaff(ctx);
  const invitations = canInvite ? await listInvitations(ctx) : [];
  const branches = (await forSchool(schoolId, (db) => db.branch.findMany({ orderBy: { code: "asc" } }))).map((b) => ({
    id: b.id,
    name: locale === "so" ? b.nameSo : b.nameEn,
  }));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const date = (d: Date) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { dateStyle: "medium", timeZone: ctx.school.timezone }).format(d);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold">{t.title}</h1>

      <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-zinc-200">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-zinc-600">
            <tr>
              <th className="px-4 py-2 font-medium">{t.colName}</th>
              <th className="px-4 py-2 font-medium">{t.colContact}</th>
              <th className="px-4 py-2 font-medium">{t.colRole}</th>
              <th className="px-4 py-2 font-medium">{t.colBranches}</th>
              <th className="px-4 py-2 font-medium">{t.colEmployeeNumber}</th>
              <th className="px-4 py-2 font-medium">{t.colStatus}</th>
              {canSuspend && <th className="px-4 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {staff.map((s) => {
              const isMe = s.membershipId === ctx.membershipId;
              return (
                <tr key={s.membershipId}>
                  <td className="px-4 py-2 font-medium">
                    {s.name}
                    {isMe && <span className="ml-1 text-xs font-normal text-zinc-500">({t.you})</span>}
                  </td>
                  <td className="px-4 py-2 text-zinc-600">{s.phoneNumber ?? s.email}</td>
                  <td className="px-4 py-2">{messages.roles[s.role]}</td>
                  <td className="px-4 py-2 text-zinc-600">
                    {s.branchIds.length === 0 ? t.allBranches : s.branchIds.map((id) => branchName.get(id)).join(", ")}
                  </td>
                  <td className="px-4 py-2">
                    {canInvite ? (
                      <EmployeeNumberForm schoolId={schoolId} membershipId={s.membershipId} value={s.employeeNumber}
                        name={s.name} t={t} />
                    ) : (
                      <span className="font-mono text-xs">{s.employeeNumber}</span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[s.status]}`}>
                      {t.status[s.status]}
                    </span>
                  </td>
                  {canSuspend && (
                    <td className="px-4 py-2">
                      {!isMe && s.status !== "REVOKED" && (
                        <StatusButton schoolId={schoolId} membershipId={s.membershipId} name={s.name} status={s.status}
                          t={t} />
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canInvite && (
        <>
          <InviteForm schoolId={schoolId} branches={branches} t={t} roles={messages.roles} />
          <section aria-label={t.pending} className="rounded-xl bg-white p-5 ring-1 ring-zinc-200">
            <h2 className="mb-3 font-medium">{t.pending}</h2>
            {invitations.length === 0 ? (
              <p className="text-sm text-zinc-600">{t.noPending}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {invitations.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {inv.inviteeName} · {messages.roles[inv.role]} · {inv.phoneNumber ?? inv.email}
                      <span className="text-zinc-500"> · {format(t.expires, { date: date(inv.expiresAt) })}</span>
                    </span>
                    <RevokeButton schoolId={schoolId} invitationId={inv.id} t={t} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
