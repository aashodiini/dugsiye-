"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { Messages } from "@/i18n/messages/en";
import {
  createTermAction,
  createYearAction,
  deleteTermAction,
  deleteYearAction,
  type ActionState,
} from "./actions";

type T = Messages["school"]["years"];

const input = "rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none";
const label = "flex flex-col gap-1 text-sm font-medium";
const button = "rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50";

function errorText(messages: T, state: ActionState) {
  if (!state?.error) return null;
  return messages.errors[state.error as keyof T["errors"]] ?? messages.errors.UNKNOWN;
}

// Clears the form after each successful save.
function useResetOnSuccess(state: ActionState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state?.ok]);
  return ref;
}

function Dates({ messages }: { messages: T }) {
  return (
    <>
      <label className={label}>
        {messages.start}
        <input type="date" name="startDate" required className={input} />
      </label>
      <label className={label}>
        {messages.end}
        <input type="date" name="endDate" required className={input} />
      </label>
    </>
  );
}

export function YearForm({ schoolId, messages }: { schoolId: string; messages: T }) {
  const [state, action, pending] = useActionState(createYearAction.bind(null, schoolId), undefined);
  const ref = useResetOnSuccess(state);
  const error = errorText(messages, state);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200">
      <h2 className="font-medium">{messages.newYear}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {messages.name}
          <input name="name" required maxLength={50} placeholder={messages.nameHint} className={input} />
        </label>
        <Dates messages={messages} />
        <button className={button} disabled={pending}>{messages.add}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function TermForm({ schoolId, academicYearId, messages }: { schoolId: string; academicYearId: string; messages: T }) {
  const [state, action, pending] = useActionState(createTermAction.bind(null, schoolId, academicYearId), undefined);
  const ref = useResetOnSuccess(state);
  const error = errorText(messages, state);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-2 border-t border-zinc-100 pt-3">
      <p className="text-sm font-medium text-zinc-700">{messages.newTerm}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label} lang="so">
          {messages.termNameSo}
          <input name="nameSo" required maxLength={100} className={input} />
        </label>
        <label className={label} lang="en">
          {messages.termNameEn}
          <input name="nameEn" required maxLength={100} className={input} />
        </label>
        <Dates messages={messages} />
        <button className={button} disabled={pending}>{messages.add}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function DeleteButton({
  schoolId,
  kind,
  id,
  messages,
}: {
  schoolId: string;
  kind: "year" | "term";
  id: string;
  messages: T;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (kind === "year" && !window.confirm(messages.confirmDeleteYear)) return;
          startTransition(async () => {
            const result = kind === "year" ? await deleteYearAction(schoolId, id) : await deleteTermAction(schoolId, id);
            setError(errorText(messages, result));
          });
        }}
        className="rounded-md px-2 py-1 text-xs text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50"
      >
        {messages.delete}
      </button>
    </span>
  );
}
