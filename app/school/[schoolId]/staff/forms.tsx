"use client";

import { useActionState, useState, useTransition } from "react";
import { format } from "@/i18n/locales";
import type { Messages } from "@/i18n/messages/en";
import {
  inviteStaffAction,
  revokeInvitationAction,
  setEmployeeNumberAction,
  setMembershipStatusAction,
  type ActionState,
} from "./actions";

type T = Messages["school"]["staff"];
type Roles = Messages["roles"];

const input = "rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none";
const label = "flex flex-col gap-1 text-sm font-medium";
const button = "rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50";
const small = "rounded-md px-2 py-1 text-xs ring-1 ring-zinc-300 hover:bg-zinc-100 disabled:opacity-40";

function errorText(t: T, state: ActionState) {
  if (!state?.error) return null;
  return t.errors[state.error as keyof T["errors"]] ?? t.errors.UNKNOWN;
}

export function InviteForm({
  schoolId,
  branches,
  t,
  roles,
}: {
  schoolId: string;
  branches: { id: string; name: string }[];
  t: T;
  roles: Roles;
}) {
  const [state, action, pending] = useActionState(inviteStaffAction.bind(null, schoolId), undefined);
  const error = errorText(t, state);
  const i = t.invite;

  return (
    <form action={action} aria-label={i.title} className="flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200">
      <h2 className="font-medium">{i.title}</h2>
      {/* A new key after each successful invitation remounts the fields empty. */}
      <InviteFields key={state?.ok ?? 0} branches={branches} t={t} roles={roles} />
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} disabled={pending}>{i.send}</button>
        {state?.ok && state.contact && !pending && (
          <span role="status" className="text-sm text-emerald-700">{format(i.sent, { contact: state.contact })}</span>
        )}
        {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
      </div>
    </form>
  );
}

function InviteFields({
  branches,
  t,
  roles,
}: {
  branches: { id: string; name: string }[];
  t: T;
  roles: Roles;
}) {
  const [role, setRole] = useState("TEACHER");
  const i = t.invite;
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {i.name}
          <input name="name" required maxLength={200} className={input} />
        </label>
        <label className={label}>
          {i.phone}
          <input name="phone" type="tel" placeholder="061 234 5678" className={input} />
        </label>
        <label className={label}>
          {i.email}
          <input name="email" type="email" className={input} />
        </label>
        <label className={label}>
          {i.role}
          <select name="role" value={role} onChange={(e) => setRole(e.target.value)} className={input}>
            {(["TEACHER", "REGISTRAR", "ACCOUNTANT", "SCHOOL_ADMIN"] as const).map((r) => (
              <option key={r} value={r}>{roles[r]}</option>
            ))}
          </select>
        </label>
      </div>
      {role === "SCHOOL_ADMIN" ? (
        <p className="text-sm text-zinc-600">{i.adminIsSchoolWide}</p>
      ) : (
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="font-medium">{i.branches}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {branches.map((b) => (
              <label key={b.id} className="flex items-center gap-1.5">
                <input type="checkbox" name="branchId" value={b.id} />
                {b.name}
              </label>
            ))}
          </div>
          <span className="text-zinc-500">{i.branchesHint}</span>
        </fieldset>
      )}
    </>
  );
}

function useAction(t: T) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<ActionState>) =>
    startTransition(async () => setError(errorText(t, await action())));
  return { pending, error, run };
}

export function StatusButton({
  schoolId,
  membershipId,
  name,
  status,
  t,
}: {
  schoolId: string;
  membershipId: string;
  name: string;
  status: "ACTIVE" | "SUSPENDED";
  t: T;
}) {
  const { pending, error, run } = useAction(t);
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (status === "ACTIVE" && !window.confirm(format(t.confirmSuspend, { name }))) return;
          run(() => setMembershipStatusAction(schoolId, membershipId, status === "ACTIVE" ? "suspend" : "reactivate"));
        }}
        className={status === "ACTIVE" ? `${small} text-red-700 ring-red-200 hover:bg-red-50` : small}
      >
        {status === "ACTIVE" ? t.suspend : t.reactivate}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

export function RevokeButton({ schoolId, invitationId, t }: { schoolId: string; invitationId: string; t: T }) {
  const { pending, error, run } = useAction(t);
  return (
    <span className="flex items-center gap-2">
      <button type="button" disabled={pending} className={small}
        onClick={() => run(() => revokeInvitationAction(schoolId, invitationId))}>
        {t.revoke}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

export function EmployeeNumberForm({
  schoolId,
  membershipId,
  value,
  name,
  t,
}: {
  schoolId: string;
  membershipId: string;
  value: string | null;
  name: string;
  t: T;
}) {
  const [state, action, pending] = useActionState(setEmployeeNumberAction.bind(null, schoolId, membershipId), undefined);
  const error = errorText(t, state);
  return (
    <form action={action} className="flex items-center gap-1">
      <input
        name="employeeNumber"
        defaultValue={value ?? ""}
        maxLength={30}
        aria-label={`${t.colEmployeeNumber}: ${name}`}
        className="w-28 rounded-md border border-zinc-300 px-2 py-1 font-mono text-xs focus:border-zinc-900 focus:outline-none"
      />
      <button className={small} disabled={pending}>{t.save}</button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </form>
  );
}
