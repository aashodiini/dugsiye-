"use client";

import { useActionState } from "react";
import type { Messages } from "@/i18n/messages/en";
import { assignTeacherAction } from "./actions";

type T = Messages["school"]["teaching"];

export function AssignForm({
  schoolId,
  sectionId,
  subjectId,
  current,
  teachers,
  label,
  t,
}: {
  schoolId: string;
  sectionId: string;
  subjectId: string;
  current: string | null;
  teachers: { membershipId: string; name: string }[];
  label: string;
  t: T;
}) {
  const [state, action, pending] = useActionState(
    assignTeacherAction.bind(null, schoolId, sectionId, subjectId),
    undefined,
  );
  const error = state?.error ? (t.errors[state.error as keyof T["errors"]] ?? t.errors.UNKNOWN) : null;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <select
        name="membershipId"
        defaultValue={current ?? ""}
        aria-label={label}
        className="rounded-md border border-zinc-300 px-2 py-1 text-sm focus:border-zinc-900 focus:outline-none"
      >
        <option value="">— {t.noTeacher} —</option>
        {teachers.map((teacher) => (
          <option key={teacher.membershipId} value={teacher.membershipId}>{teacher.name}</option>
        ))}
      </select>
      <button
        disabled={pending}
        className="rounded-md px-2 py-1 text-xs ring-1 ring-zinc-300 hover:bg-zinc-100 disabled:opacity-40"
      >
        {t.save}
      </button>
      {state?.ok && !pending && <span role="status" className="text-xs text-emerald-700">{t.saved}</span>}
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </form>
  );
}
