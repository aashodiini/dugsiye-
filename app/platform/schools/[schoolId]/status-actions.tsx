"use client";

import { useActionState } from "react";
import { changeSchoolStatusAction, type ActionState } from "@/app/platform/actions";
import type { Messages } from "@/i18n/messages/en";
import type { SchoolTransition } from "@/server/platform/schools";

export function StatusActions({
  schoolId,
  status,
  messages,
}: {
  schoolId: string;
  status: "ACTIVE" | "SUSPENDED";
  messages: Messages["platform"];
}) {
  const d = messages.detail;
  if (status === "ACTIVE") {
    return (
      <TransitionForm schoolId={schoolId} transition="suspend" label={d.suspend} help={d.suspendHelp}
        reasonRequired messages={messages} />
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <TransitionForm schoolId={schoolId} transition="reactivate" label={d.reactivate} messages={messages} />
      <TransitionForm schoolId={schoolId} transition="archive" label={d.archive} help={d.archiveHelp}
        reasonRequired danger messages={messages} />
    </div>
  );
}

function TransitionForm({
  schoolId,
  transition,
  label,
  help,
  reasonRequired = false,
  danger = false,
  messages,
}: {
  schoolId: string;
  transition: SchoolTransition;
  label: string;
  help?: string;
  reasonRequired?: boolean;
  danger?: boolean;
  messages: Messages["platform"];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    changeSchoolStatusAction.bind(null, schoolId, transition),
    undefined,
  );
  const error = state?.error
    ? (messages.errors[state.error as keyof typeof messages.errors] ?? messages.errors.UNKNOWN)
    : null;

  return (
    <form action={action} className="flex flex-col gap-2 text-sm">
      {help && <p className="text-zinc-600">{help}</p>}
      {reasonRequired && (
        <label className="flex flex-col gap-1 font-medium">
          {messages.detail.reasonLabel}
          <input
            name="reason"
            required
            maxLength={500}
            className="rounded-md border border-zinc-300 px-3 py-2 font-normal focus:border-zinc-900 focus:outline-none"
          />
        </label>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button
        disabled={pending}
        className={`self-start rounded-md px-3 py-2 font-medium text-white disabled:opacity-50 ${
          danger ? "bg-red-700 hover:bg-red-800" : "bg-zinc-900 hover:bg-zinc-700"
        }`}
      >
        {label}
      </button>
    </form>
  );
}
