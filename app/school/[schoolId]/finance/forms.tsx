"use client";

import { useState, useTransition, type ReactNode } from "react";
import { format } from "@/i18n/locales";
import type { Messages } from "@/i18n/messages/en";
import { formatCents } from "@/modules/finance/money";
import { button, input, label, small, useSubmit, type Option } from "../students/fields";
import {
  addChargeAction,
  createCategoryAction,
  deleteCategoryAction,
  issueAheadAction,
  issueInvoicesAction,
  removeChargeAction,
  setPricesAction,
  type ActionState,
} from "./actions";

export type T = Messages["school"]["finance"];

export function Result({ t, state, pending, ok = t.saved }: { t: T; state: ActionState; pending: boolean; ok?: string }) {
  if (pending) return null;
  if (state.error) {
    const text = t.errors[state.error as keyof T["errors"]] ?? t.errors.UNKNOWN;
    return <span role="alert" className="text-sm text-red-700">{text}</span>;
  }
  return state.ok ? <span role="status" className="text-sm text-emerald-700">{ok}</span> : null;
}

export function RunButton({
  t,
  run,
  confirm,
  className = small,
  children,
}: {
  t: T;
  run: () => Promise<ActionState>;
  confirm?: string;
  className?: string;
  children: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>({});
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          startTransition(async () => setState(await run()));
        }}
      >
        {children}
      </button>
      {state.error && <Result t={t} state={state} pending={pending} />}
    </span>
  );
}

export function CategoryForm({ schoolId, t }: { schoolId: string; t: T }) {
  const { state, pending, onSubmit } = useSubmit(createCategoryAction.bind(null, schoolId));
  return (
    <form onSubmit={onSubmit} aria-label={t.newFee} className="flex flex-col gap-2">
      {/* A new key after each fee added remounts the fields empty. */}
      <div key={state.ok ?? 0} className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {t.nameSo}
          <input name="nameSo" required maxLength={100} className={input} />
        </label>
        <label className={label}>
          {t.nameEn}
          <input name="nameEn" required maxLength={100} className={input} />
        </label>
        <label className={label}>
          {t.kind}
          <select name="kind" className={input}>
            <option value="MONTHLY">{t.kinds.MONTHLY}</option>
            <option value="ONE_OFF">{t.kinds.ONE_OFF}</option>
          </select>
        </label>
        <button className={button} disabled={pending}>{t.newFee}</button>
      </div>
      <Result t={t} state={state} pending={pending} />
    </form>
  );
}

export function DeleteCategoryButton({ schoolId, categoryId, name, t }: { schoolId: string; categoryId: string; name: string; t: T }) {
  return (
    <RunButton t={t} confirm={format(t.confirmDeleteFee, { name })} run={() => deleteCategoryAction(schoolId, categoryId)}>
      {t.delete}
    </RunButton>
  );
}

export function PriceTable({
  schoolId,
  academicYearId,
  levels,
  fees,
  prices,
  t,
}: {
  schoolId: string;
  academicYearId: string;
  levels: Option[];
  fees: Option[];
  prices: Record<string, string>; // "<class level>:<fee>" → "25.50"
  t: T;
}) {
  const { state, pending, onSubmit } = useSubmit(setPricesAction.bind(null, schoolId, academicYearId));
  return (
    <form onSubmit={onSubmit} aria-label={t.prices} className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead>
            <tr className="text-left text-zinc-600">
              <th className="py-2 pr-4 font-medium">{t.classLevel}</th>
              {fees.map((f) => <th key={f.id} className="px-2 py-2 font-medium">{f.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {levels.map((level) => (
              <tr key={level.id}>
                <th scope="row" className="py-1 pr-4 text-left font-normal">{level.name}</th>
                {fees.map((fee) => (
                  <td key={fee.id} className="px-2 py-1">
                    <input
                      name={`price:${level.id}:${fee.id}`}
                      defaultValue={prices[`${level.id}:${fee.id}`] ?? ""}
                      inputMode="decimal"
                      placeholder="—"
                      aria-label={`${fee.name}, ${level.name}`}
                      className="w-24 rounded-md border border-zinc-300 px-2 py-1 text-right tabular-nums focus:border-zinc-900 focus:outline-none"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>{t.savePrices}</button>
        <Result t={t} state={state} pending={pending} />
      </div>
    </form>
  );
}

export function IssueButton({
  schoolId,
  seen,
  monthName,
  t,
}: {
  schoolId: string;
  seen: { branchId: string; month: string; expectedCount: number; expectedTotalCents: number };
  monthName: string;
  t: T;
}) {
  const values = { count: String(seen.expectedCount), total: formatCents(seen.expectedTotalCents), month: monthName };
  return (
    <RunButton t={t} className={button} confirm={format(t.confirmIssue, values)} run={() => issueInvoicesAction(schoolId, seen)}>
      {format(t.issue, values)}
    </RunButton>
  );
}

type Ids = { schoolId: string; studentId: string; t: T };

export function ChargeForm({ schoolId, studentId, t, fees }: Ids & { fees: Option[] }) {
  const { state, pending, onSubmit } = useSubmit(addChargeAction.bind(null, schoolId, studentId));
  return (
    <form onSubmit={onSubmit} aria-label={t.addCharge} className="flex flex-wrap items-end gap-3">
      <label className={label}>
        {t.addCharge}
        <select name="feeCategoryId" required defaultValue="" className={input}>
          <option value="" disabled>—</option>
          {fees.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <button className={button} disabled={pending}>{t.add}</button>
      <Result t={t} state={state} pending={pending} />
    </form>
  );
}

export function RemoveChargeButton({ schoolId, studentId, chargeId, t }: Ids & { chargeId: string }) {
  return <RunButton t={t} run={() => removeChargeAction(schoolId, studentId, chargeId)}>{t.remove}</RunButton>;
}

export function IssueAheadForm({ schoolId, studentId, t }: Ids) {
  const { state, pending, onSubmit } = useSubmit(issueAheadAction.bind(null, schoolId, studentId));
  return (
    <form onSubmit={onSubmit} aria-label={t.payAhead} className="flex flex-wrap items-end gap-3">
      <label className={label}>
        {t.monthsToIssue}
        <input type="number" name="months" min={1} max={12} defaultValue={1} required className={input} />
      </label>
      <button className={button} disabled={pending}>{t.payAhead}</button>
      <Result t={t} state={state} pending={pending} ok={t.issued} />
    </form>
  );
}

export function PrintButton({ label: text }: { label: string }) {
  return <button type="button" onClick={() => window.print()} className={`${button} print:hidden`}>{text}</button>;
}
