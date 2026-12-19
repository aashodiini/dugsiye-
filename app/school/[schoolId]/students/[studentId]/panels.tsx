"use client";

import { useState } from "react";
import { format } from "@/i18n/locales";
import {
  addGuardianAction,
  enrollAction,
  readmitAction,
  removeGuardianAction,
  setGuardianDutyAction,
  transferAction,
  updateGuardianAction,
  updateStudentAction,
  withdrawAction,
} from "../actions";
import {
  ActionButton,
  button,
  GuardianFields,
  input,
  label,
  Review,
  Status,
  StudentFields,
  useSubmit,
  type Option,
  type SectionOption,
  type StudentValues,
  type T,
} from "../fields";

type Ids = { schoolId: string; studentId: string; t: T };
type Languages = { so: string; en: string };

export function EditStudent({ schoolId, studentId, t, value, today }: Ids & { value: StudentValues; today: string }) {
  const { state, pending, onSubmit } = useSubmit(updateStudentAction.bind(null, schoolId, studentId));
  return (
    <form onSubmit={onSubmit} aria-label={t.edit} className="flex flex-col gap-3">
      <StudentFields t={t} value={value} today={today} />
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>{t.save}</button>
        <Status t={t} state={state} pending={pending} />
      </div>
    </form>
  );
}

export type GuardianView = {
  id: string;
  fullName: string;
  phoneNumber: string;
  preferredLocale: "so" | "en";
  isPrimaryContact: boolean;
  isFeePayer: boolean;
};

export function GuardianActions({
  schoolId,
  studentId,
  t,
  guardian: g,
  languages,
}: Ids & { guardian: GuardianView; languages: Languages }) {
  const { state, pending, onSubmit } = useSubmit(updateGuardianAction.bind(null, schoolId, studentId, g.id));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {!g.isPrimaryContact && (
          <ActionButton t={t} run={() => setGuardianDutyAction(schoolId, studentId, g.id, "primaryContact")}>
            {t.makePrimaryContact}
          </ActionButton>
        )}
        {!g.isFeePayer && (
          <ActionButton t={t} run={() => setGuardianDutyAction(schoolId, studentId, g.id, "feePayer")}>
            {t.makeFeePayer}
          </ActionButton>
        )}
        {!g.isPrimaryContact && !g.isFeePayer && (
          <ActionButton
            t={t}
            run={() => removeGuardianAction(schoolId, studentId, g.id)}
            confirm={format(t.confirmRemoveGuardian, { name: g.fullName })}
          >
            {t.remove}
          </ActionButton>
        )}
      </div>
      <details>
        <summary className="cursor-pointer text-xs text-zinc-600 underline">{t.editGuardian}</summary>
        <form onSubmit={onSubmit} aria-label={`${t.editGuardian}: ${g.fullName}`} className="mt-2 flex flex-col gap-3">
          <GuardianFields t={t} languages={languages} value={g} withRelationship={false} />
          <div className="flex items-center gap-3">
            <button className={button} disabled={pending}>{t.save}</button>
            <Status t={t} state={state} pending={pending} />
          </div>
        </form>
      </details>
    </div>
  );
}

export function AddGuardian({ schoolId, studentId, t, languages }: Ids & { languages: Languages }) {
  const { state, pending, onSubmit, clearReview } = useSubmit(addGuardianAction.bind(null, schoolId, studentId));
  return (
    <form
      onSubmit={onSubmit}
      onChange={(event) => {
        if (state.review && (event.target as unknown as HTMLInputElement).name === "guardianPhone") clearReview();
      }}
      aria-label={t.addGuardian}
      className="mt-3 flex flex-col gap-3"
    >
      {/* A new key after each guardian added remounts the fields empty. */}
      <GuardianFields key={state.ok ?? 0} t={t} languages={languages} />
      {state.review && <Review t={t} review={state.review} />}
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>{t.addGuardian}</button>
        <Status t={t} state={state} pending={pending} />
      </div>
    </form>
  );
}

export function EnrollForm({ schoolId, studentId, t, sections }: Ids & { sections: SectionOption[] }) {
  const { state, pending, onSubmit } = useSubmit(enrollAction.bind(null, schoolId, studentId));
  if (sections.length === 0) return <p className="text-sm text-zinc-600">{t.noSections}</p>;
  return (
    <form onSubmit={onSubmit} aria-label={t.enroll} className="flex flex-wrap items-end gap-3">
      <label className={label}>
        {t.section}
        <select name="sectionId" required defaultValue="" className={input}>
          <option value="" disabled>—</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <button className={button} disabled={pending}>{t.enroll}</button>
      <Status t={t} state={state} pending={pending} />
    </form>
  );
}

export function TransferForm({
  schoolId,
  studentId,
  t,
  name,
  branches,
  sections,
}: Ids & { name: string; branches: Option[]; sections: SectionOption[] }) {
  const { state, pending, onSubmit } = useSubmit(transferAction.bind(null, schoolId, studentId));
  const [branchId, setBranchId] = useState("");
  return (
    <form
      onSubmit={(event) => {
        if (window.confirm(format(t.confirmTransfer, { name }))) onSubmit(event);
        else event.preventDefault();
      }}
      aria-label={t.transfer}
      className="flex flex-wrap items-end gap-3"
    >
      <label className={label}>
        {t.newBranch}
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
      <button className={button} disabled={pending}>{t.transfer}</button>
      <Status t={t} state={state} pending={pending} />
    </form>
  );
}

export function WithdrawForm({ schoolId, studentId, t, name }: Ids & { name: string }) {
  const { state, pending, onSubmit } = useSubmit(withdrawAction.bind(null, schoolId, studentId));
  return (
    <form
      onSubmit={(event) => {
        if (window.confirm(format(t.confirmWithdraw, { name }))) onSubmit(event);
        else event.preventDefault();
      }}
      aria-label={t.withdraw}
      className="flex flex-wrap items-end gap-3"
    >
      <label className={label}>
        {t.reason}
        <input name="reason" required maxLength={500} className={input} />
      </label>
      <button className={button} disabled={pending}>{t.withdraw}</button>
      <Status t={t} state={state} pending={pending} />
    </form>
  );
}

export function ReadmitButton({ schoolId, studentId, t }: Ids) {
  return <ActionButton t={t} run={() => readmitAction(schoolId, studentId)}>{t.readmit}</ActionButton>;
}
