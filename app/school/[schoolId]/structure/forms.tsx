"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { Messages } from "@/i18n/messages/en";
import {
  createClassLevelAction,
  createSubjectAction,
  deleteClassLevelAction,
  deleteSubjectAction,
  moveClassLevelAction,
  setClassLevelSubjectsAction,
  type ActionState,
} from "./actions";

type T = Messages["school"]["structure"];

const input = "rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none";
const label = "flex flex-col gap-1 text-sm font-medium";
const button = "rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50";
const small = "rounded-md px-2 py-1 text-xs ring-1 ring-zinc-300 hover:bg-zinc-100 disabled:opacity-40";

function errorText(t: T, state: ActionState) {
  if (!state?.error) return null;
  return t.errors[state.error as keyof T["errors"]] ?? t.errors.UNKNOWN;
}

function useResetOnSuccess(state: ActionState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state?.ok]);
  return ref;
}

function NameFields({ t }: { t: T }) {
  return (
    <>
      <label className={label} lang="so">
        {t.nameSo}
        <input name="nameSo" required maxLength={100} className={input} />
      </label>
      <label className={label} lang="en">
        {t.nameEn}
        <input name="nameEn" required maxLength={100} className={input} />
      </label>
    </>
  );
}

export function ClassLevelForm({ schoolId, t }: { schoolId: string; t: T }) {
  const [state, action, pending] = useActionState(createClassLevelAction.bind(null, schoolId), undefined);
  const ref = useResetOnSuccess(state);
  const error = errorText(t, state);
  return (
    <form ref={ref} action={action} aria-label={t.newClassLevel} className="flex flex-col gap-2 border-t border-zinc-100 pt-3">
      <p className="text-sm font-medium text-zinc-700">{t.newClassLevel}</p>
      <div className="flex flex-wrap items-end gap-3">
        <NameFields t={t} />
        <button className={button} disabled={pending}>{t.add}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function SubjectForm({ schoolId, t }: { schoolId: string; t: T }) {
  const [state, action, pending] = useActionState(createSubjectAction.bind(null, schoolId), undefined);
  const ref = useResetOnSuccess(state);
  const error = errorText(t, state);
  return (
    <form ref={ref} action={action} aria-label={t.newSubject} className="flex flex-col gap-2 border-t border-zinc-100 pt-3">
      <p className="text-sm font-medium text-zinc-700">{t.newSubject}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {t.code}
          <input
            name="code"
            required
            maxLength={20}
            placeholder={t.codeHint}
            pattern="[A-Za-z0-9][A-Za-z0-9\-]{0,19}"
            className={`${input} w-32 font-mono uppercase`}
          />
        </label>
        <NameFields t={t} />
        <button className={button} disabled={pending}>{t.add}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

// Buttons that call an action directly and show its error next to them.
export function RowActions({
  t,
  actions,
}: {
  t: T;
  actions: { label: string; run: () => Promise<ActionState>; disabled?: boolean; danger?: boolean }[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-1">
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          disabled={pending || a.disabled}
          onClick={() => startTransition(async () => setError(errorText(t, await a.run())))}
          className={a.danger ? `${small} text-red-700 ring-red-200 hover:bg-red-50` : small}
        >
          {a.label}
        </button>
      ))}
    </span>
  );
}

export function ClassLevelActions({
  schoolId,
  classLevelId,
  first,
  last,
  t,
}: {
  schoolId: string;
  classLevelId: string;
  first: boolean;
  last: boolean;
  t: T;
}) {
  return (
    <RowActions
      t={t}
      actions={[
        { label: `↑ ${t.moveUp}`, run: () => moveClassLevelAction(schoolId, classLevelId, "up"), disabled: first },
        { label: `↓ ${t.moveDown}`, run: () => moveClassLevelAction(schoolId, classLevelId, "down"), disabled: last },
        { label: t.delete, run: () => deleteClassLevelAction(schoolId, classLevelId), danger: true },
      ]}
    />
  );
}

export function SubjectActions({ schoolId, subjectId, t }: { schoolId: string; subjectId: string; t: T }) {
  return (
    <RowActions t={t} actions={[{ label: t.delete, run: () => deleteSubjectAction(schoolId, subjectId), danger: true }]} />
  );
}

export function LevelSubjectsForm({
  schoolId,
  classLevelId,
  levelName,
  subjects,
  selected,
  t,
}: {
  schoolId: string;
  classLevelId: string;
  levelName: string;
  subjects: { id: string; code: string; name: string }[];
  selected: string[];
  t: T;
}) {
  const [state, action, pending] = useActionState(
    setClassLevelSubjectsAction.bind(null, schoolId, classLevelId),
    undefined,
  );
  const error = errorText(t, state);
  return (
    <form action={action} aria-label={levelName} className="flex flex-col gap-2 border-t border-zinc-100 py-3 first:border-0">
      <p className="text-sm font-medium">{levelName}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {subjects.map((s) => (
          <label key={s.id} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="subjectId" value={s.id} defaultChecked={selected.includes(s.id)} />
            {s.name}
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>{t.save}</button>
        {state?.ok && !pending && <span role="status" className="text-sm text-emerald-700">{t.saved}</span>}
        {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
      </div>
    </form>
  );
}
