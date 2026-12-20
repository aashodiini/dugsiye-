"use client";

import { useActionState, useState, useTransition } from "react";
import { format } from "@/i18n/locales";
import type { Messages } from "@/i18n/messages/en";
import {
  createClosureAction,
  createPeriodAction,
  deleteClosureAction,
  deletePeriodAction,
  setDaysOffAction,
  type ActionState,
} from "./actions";

type T = Messages["school"]["closures"];

const input = "rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none";
const label = "flex flex-col gap-1 text-sm font-medium";
const button = "rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50";

function errorText(t: T, state: ActionState) {
  if (!state?.error) return null;
  return t.errors[state.error as keyof T["errors"]] ?? t.errors.UNKNOWN;
}

export function DaysOffForm({
  schoolId,
  weekdays,
  daysOff,
  t,
}: {
  schoolId: string;
  weekdays: { day: number; name: string }[];
  daysOff: number[];
  t: T;
}) {
  const [state, action, pending] = useActionState(setDaysOffAction.bind(null, schoolId), undefined);
  const error = errorText(t, state);
  return (
    // Keyed by the saved days, so the boxes always show what was stored.
    <form key={daysOff.join()} action={action} aria-label={t.daysOff} className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {weekdays.map((w) => (
          <label key={w.day} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="day" value={w.day} defaultChecked={daysOff.includes(w.day)} />
            {w.name}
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

export function ClosureForm({
  schoolId,
  branches,
  t,
}: {
  schoolId: string;
  branches: { id: string; name: string }[];
  t: T;
}) {
  const [state, action, pending] = useActionState(createClosureAction.bind(null, schoolId), undefined);
  const error = errorText(t, state);
  return (
    <form action={action} aria-label={t.newClosure} className="flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200">
      <h2 className="font-medium">{t.newClosure}</h2>
      {/* A new key after each successful save remounts the fields empty. */}
      <div key={state?.ok ?? 0} className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {t.nameSo}
          <input name="nameSo" required maxLength={100} className={input} />
        </label>
        <label className={label}>
          {t.nameEn}
          <input name="nameEn" required maxLength={100} className={input} />
        </label>
        <label className={label}>
          {t.start}
          <input type="date" name="startDate" required className={input} />
        </label>
        <label className={label}>
          {t.end}
          <input type="date" name="endDate" required className={input} />
        </label>
        <label className={label}>
          {t.appliesTo}
          <select name="branchId" defaultValue="" className={input}>
            <option value="">{t.wholeSchool}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </label>
        <button className={button} disabled={pending}>{t.add}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function PeriodForm({ schoolId, t }: { schoolId: string; t: T }) {
  const [state, action, pending] = useActionState(createPeriodAction.bind(null, schoolId), undefined);
  const error = errorText(t, state);
  return (
    <form action={action} aria-label={t.newPeriod} className="flex flex-col gap-2">
      <div key={state?.ok ?? 0} className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {t.periodStart}
          <input type="date" name="startDate" required className={input} />
        </label>
        <label className={label}>
          {t.periodEnd}
          <input type="date" name="endDate" required className={input} />
        </label>
        <button className={button} disabled={pending}>{t.newPeriod}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function DeletePeriodButton({ schoolId, periodId, t }: { schoolId: string; periodId: string; t: T }) {
  return <DeleteButton t={t} confirm={t.confirmDeletePeriod} run={() => deletePeriodAction(schoolId, periodId)} />;
}

export function DeleteClosureButton({
  schoolId,
  closureId,
  name,
  t,
}: {
  schoolId: string;
  closureId: string;
  name: string;
  t: T;
}) {
  return (
    <DeleteButton
      t={t}
      confirm={format(t.confirmDelete, { name })}
      run={() => deleteClosureAction(schoolId, closureId)}
    />
  );
}

function DeleteButton({ t, confirm, run }: { t: T; confirm: string; run: () => Promise<ActionState> }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(confirm)) return;
          startTransition(async () => setError(errorText(t, await run())));
        }}
        className="rounded-md px-2 py-1 text-xs text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50"
      >
        {t.delete}
      </button>
    </span>
  );
}
