"use client";

import { useState, useTransition, type ReactNode, type SubmitEvent } from "react";
import { format } from "@/i18n/locales";
import type { Messages } from "@/i18n/messages/en";
import type { ActionState } from "./actions";

// Building blocks shared by the registration form and the student page.

export type T = Messages["school"]["students"];
export type Option = { id: string; name: string };
export type SectionOption = Option & { branchId: string };

export const input =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-normal focus:border-zinc-900 focus:outline-none";
export const label = "flex flex-col gap-1 text-sm font-medium";
export const button =
  "self-start rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50";
export const small = "rounded-md px-2 py-1 text-xs ring-1 ring-zinc-300 hover:bg-zinc-100 disabled:opacity-40";

export function errorText(t: T, state: ActionState): string | null {
  if (!state.error) return null;
  return t.errors[state.error as keyof T["errors"]] ?? t.errors.UNKNOWN;
}

// Submits a form to an action. Unlike <form action>, React doesn't clear the
// fields afterwards, so nothing typed is lost when something needs fixing.
export function useSubmit(action: (form: FormData) => Promise<ActionState>) {
  const [state, setState] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => setState(await action(form)));
  };
  return { state, pending, onSubmit, clearReview: () => setState({}) };
}

export function Status({ t, state, pending }: { t: T; state: ActionState; pending: boolean }) {
  const error = errorText(t, state);
  if (pending) return null;
  if (error) return <span role="alert" className="text-sm text-red-700">{error}</span>;
  if (state.ok) return <span role="status" className="text-sm text-emerald-700">{t.saved}</span>;
  return null;
}

function Text({ name, text, value, required }: { name: string; text: string; value?: string | null; required?: boolean }) {
  return (
    <label className={label}>
      {text}
      <input name={name} required={required} maxLength={name === "motherFullName" ? 200 : 60} defaultValue={value ?? ""} className={input} />
    </label>
  );
}

export type StudentValues = {
  givenName: string;
  fatherName: string;
  grandfatherName: string;
  greatGrandfatherName: string | null;
  motherFullName: string | null;
  gender: "MALE" | "FEMALE";
  dateOfBirth: string;
  admissionNumber: string;
};

export function StudentFields({ t, value, suggested, today }: { t: T; value?: StudentValues; suggested?: string; today: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Text name="givenName" text={t.givenName} value={value?.givenName} required />
      <Text name="fatherName" text={t.fatherName} value={value?.fatherName} required />
      <Text name="grandfatherName" text={t.grandfatherName} value={value?.grandfatherName} required />
      <Text name="greatGrandfatherName" text={t.greatGrandfatherName} value={value?.greatGrandfatherName} />
      <Text name="motherFullName" text={t.motherFullName} value={value?.motherFullName} />
      <label className={label}>
        {t.gender}
        <select name="gender" required defaultValue={value?.gender ?? ""} className={input}>
          <option value="" disabled>—</option>
          <option value="FEMALE">{t.genders.FEMALE}</option>
          <option value="MALE">{t.genders.MALE}</option>
        </select>
      </label>
      <label className={label}>
        {t.dateOfBirth}
        <input type="date" name="dateOfBirth" required min="1950-01-01" max={today} defaultValue={value?.dateOfBirth} className={input} />
      </label>
      <label className={label}>
        {t.admissionNumber}
        <input
          name="admissionNumber"
          required={!suggested}
          maxLength={30}
          defaultValue={value?.admissionNumber}
          placeholder={suggested && format(t.automatic, { number: suggested })}
          className={`${input} font-mono`}
        />
      </label>
    </div>
  );
}

export function GuardianFields({
  t,
  languages,
  value,
  withRelationship = true,
}: {
  t: T;
  languages: { so: string; en: string };
  value?: { fullName: string; phoneNumber: string; preferredLocale: "so" | "en" };
  withRelationship?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className={label}>
        {t.guardianName}
        <input name="guardianName" required maxLength={200} defaultValue={value?.fullName} className={input} />
      </label>
      <label className={label}>
        {t.guardianPhone}
        <input name="guardianPhone" type="tel" required placeholder="061 234 5678" defaultValue={value?.phoneNumber} className={input} />
      </label>
      {withRelationship && (
        <label className={label}>
          {t.relationship}
          <select name="relationship" defaultValue="FATHER" className={input}>
            {(Object.keys(t.relationships) as (keyof T["relationships"])[]).map((r) => (
              <option key={r} value={r}>{t.relationships[r]}</option>
            ))}
          </select>
        </label>
      )}
      <label className={label}>
        {t.guardianLocale}
        <select name="guardianLocale" defaultValue={value?.preferredLocale ?? "so"} className={input}>
          <option value="so">{languages.so}</option>
          <option value="en">{languages.en}</option>
        </select>
      </label>
    </div>
  );
}

// Shown when nothing was saved because a person has to decide: is this the
// same student, and is this phone the same guardian? (CONTEXT.md: Guardian match)
export function Review({ t, review }: { t: T; review: NonNullable<ActionState["review"]> }) {
  return (
    <section aria-label={t.review} className="flex flex-col gap-4 rounded-xl bg-amber-50 p-5 ring-1 ring-amber-200">
      <p className="text-sm font-medium" role="alert">{t.review}</p>
      {review.duplicates.length > 0 && (
        <div className="flex flex-col gap-2 text-sm">
          <p>{t.duplicateFound}</p>
          <ul className="list-disc pl-5">
            {review.duplicates.map((d) => (
              <li key={d.admissionNumber}>
                {d.name} · {d.admissionNumber} · {d.dateOfBirth}
                {d.motherFullName && ` · ${t.motherFullName}: ${d.motherFullName}`}
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="confirmDuplicate" required />
            {t.confirmDuplicate}
          </label>
        </div>
      )}
      {review.guardianMatches.length > 0 && (
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-2">{t.guardianFound}</legend>
          {review.guardianMatches.map((g) => (
            <label key={g.id} className="flex items-center gap-2">
              <input type="radio" name="guardianChoice" value={g.id} required />
              {format(t.linkGuardian, { name: g.fullName, children: g.children.join(", ") || "—" })}
            </label>
          ))}
          <label className="flex items-center gap-2">
            <input type="radio" name="guardianChoice" value="new" required />
            {t.newGuardian}
          </label>
        </fieldset>
      )}
    </section>
  );
}

// Changing what a match was based on makes the old answer meaningless.
export const MATCH_FIELDS = ["givenName", "fatherName", "grandfatherName", "guardianPhone"];

export function ActionButton({
  t,
  run,
  confirm,
  children,
}: {
  t: T;
  run: () => Promise<ActionState>;
  confirm?: string;
  children: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>({});
  const error = errorText(t, state);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        className={small}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          startTransition(async () => setState(await run()));
        }}
      >
        {children}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
