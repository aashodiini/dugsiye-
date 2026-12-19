"use client";

import { useState } from "react";
import { registerStudentAction } from "../actions";
import {
  button,
  GuardianFields,
  input,
  label,
  MATCH_FIELDS,
  Review,
  Status,
  StudentFields,
  useSubmit,
  type Option,
  type SectionOption,
  type T,
} from "../fields";

const card = "flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200";

export function RegisterForm({
  schoolId,
  branches,
  sections,
  suggested,
  today,
  languages,
  t,
}: {
  schoolId: string;
  branches: Option[];
  sections: SectionOption[];
  suggested: string;
  today: string;
  languages: { so: string; en: string };
  t: T;
}) {
  const { state, pending, onSubmit, clearReview } = useSubmit(registerStudentAction.bind(null, schoolId));
  const [branchId, setBranchId] = useState(branches.length === 1 ? branches[0].id : "");

  return (
    <form
      onSubmit={onSubmit}
      onChange={(event) => {
        const { name } = event.target as unknown as HTMLInputElement;
        if (state.review && MATCH_FIELDS.includes(name)) clearReview();
      }}
      aria-label={t.register}
      className="flex flex-col gap-5"
    >
      <section className={card}>
        <h2 className="font-medium">{t.student}</h2>
        <StudentFields t={t} suggested={suggested} today={today} />
      </section>

      <section className={card}>
        <h2 className="font-medium">{t.guardian}</h2>
        <p className="text-sm text-zinc-600">{t.guardianHint}</p>
        <GuardianFields t={t} languages={languages} />
      </section>

      <section className={card}>
        <h2 className="font-medium">{t.place}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            {t.branch}
            <select name="branchId" required value={branchId} onChange={(e) => setBranchId(e.target.value)} className={input}>
              <option value="" disabled>—</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.section}
            <select key={branchId} name="sectionId" defaultValue="" className={input}>
              <option value="">{t.noSectionYet}</option>
              {sections.filter((s) => s.branchId === branchId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        </div>
      </section>

      {state.review && <Review t={t} review={state.review} />}
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>{t.register}</button>
        <Status t={t} state={state} pending={pending} />
      </div>
    </form>
  );
}
