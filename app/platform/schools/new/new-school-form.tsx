"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createSchoolAction, type ActionState } from "@/app/platform/actions";
import type { Messages } from "@/i18n/messages/en";

const TIME_ZONES = ["Africa/Mogadishu", "Africa/Nairobi", "Africa/Djibouti", "Africa/Addis_Ababa", "Asia/Dubai", "Europe/London", "UTC"];

export function NewSchoolForm({
  messages,
  languages,
}: {
  messages: Messages["platform"];
  languages: Messages["language"];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createSchoolAction, undefined);
  const f = messages.form;
  const error = state?.error
    ? (messages.errors[state.error as keyof typeof messages.errors] ?? messages.errors.UNKNOWN)
    : null;

  const input =
    "w-full rounded-md border border-zinc-300 px-3 py-2 text-base focus:border-zinc-900 focus:outline-none";
  const label = "flex flex-col gap-1 text-sm font-medium";
  const fieldset = "flex flex-col gap-4 rounded-xl bg-white p-5 ring-1 ring-zinc-200";

  return (
    <form action={action} className="flex flex-col gap-5">
      <fieldset className={fieldset}>
        <label className={label}>
          {f.schoolName}
          <input name="name" required minLength={2} maxLength={200} className={input} />
        </label>
        <label className={label}>
          {f.schoolCode}
          <input
            name="schoolCode"
            required
            pattern="[A-Za-z0-9][A-Za-z0-9\-]{1,29}"
            className={`${input} font-mono uppercase`}
          />
          <span className="font-normal text-zinc-500">{f.schoolCodeHint}</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            {f.defaultLanguage}
            <select name="defaultLocale" defaultValue="so" className={input}>
              <option value="so">{languages.so}</option>
              <option value="en">{languages.en}</option>
            </select>
          </label>
          <label className={label}>
            {f.timezone}
            <select name="timezone" defaultValue="Africa/Mogadishu" className={input}>
              {TIME_ZONES.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className="mb-2 font-medium">{f.firstBranch}</legend>
        <label className={label}>
          {f.branchCode}
          <input
            name="branchCode"
            required
            pattern="[A-Za-z0-9][A-Za-z0-9\-]{1,29}"
            className={`${input} font-mono uppercase`}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label} lang="so">
            {f.branchNameSo}
            <input name="branchNameSo" required maxLength={200} className={input} />
          </label>
          <label className={label} lang="en">
            {f.branchNameEn}
            <input name="branchNameEn" required maxLength={200} className={input} />
          </label>
        </div>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className="mb-2 font-medium">{f.firstAdmin}</legend>
        <label className={label}>
          {f.adminName}
          <input name="adminName" required maxLength={200} className={input} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            {f.adminPhone}
            <input name="adminPhone" type="tel" placeholder="061 234 5678" className={input} />
          </label>
          <label className={label}>
            {f.adminEmail}
            <input name="adminEmail" type="email" className={input} />
          </label>
        </div>
        <p className="text-sm text-zinc-500">{f.adminHint}</p>
      </fieldset>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex items-center gap-3">
        <button
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
        >
          {f.create}
        </button>
        <Link href="/platform" className="text-sm text-zinc-600 underline">{f.cancel}</Link>
      </div>
    </form>
  );
}
