"use client";

import { useState } from "react";
import { button, input, label, useSubmit, type Option } from "../students/fields";
import {
  adjustInvoiceAction,
  createArrangementAction,
  recordPaymentAction,
  reversePaymentAction,
  revokeArrangementAction,
} from "./actions";
import { Result, RunButton, type T } from "./forms";

type Ids = { schoolId: string; studentId: string; t: T };

// After saving, the action opens the receipt to print.
export function PaymentForm({
  schoolId,
  studentId,
  t,
  owedCents,
  owedText,
}: Ids & { owedCents: number; owedText: string }) {
  const { state, pending, onSubmit } = useSubmit(recordPaymentAction.bind(null, schoolId, studentId, owedCents));
  const [method, setMethod] = useState<keyof T["methods"]>("CASH");
  return (
    <form onSubmit={onSubmit} aria-label={t.recordPayment} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {t.amount}
          <input name="amount" required inputMode="decimal" defaultValue={owedText} className={input} />
        </label>
        <label className={label}>
          {t.method}
          <select name="method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className={input}>
            {(Object.keys(t.methods) as (keyof T["methods"])[]).map((m) => <option key={m} value={m}>{t.methods[m]}</option>)}
          </select>
        </label>
        {method === "MOBILE_MONEY" && (
          <label className={label}>
            {t.provider}
            <select name="mobileProvider" required defaultValue="" className={input}>
              <option value="" disabled>—</option>
              {(Object.keys(t.providers) as (keyof T["providers"])[]).map((p) => <option key={p} value={p}>{t.providers[p]}</option>)}
            </select>
          </label>
        )}
        {method !== "CASH" && (
          <label className={label}>
            {t.reference}
            <input name="reference" required maxLength={50} className={input} />
          </label>
        )}
        <button className={button} disabled={pending}>{t.recordPayment}</button>
      </div>
      <p className="text-sm text-zinc-600">{t.paymentHint}</p>
      <Result t={t} state={state} pending={pending} />
    </form>
  );
}

export function ReverseForm({ schoolId, paymentId, t }: { schoolId: string; paymentId: string; t: T }) {
  const { state, pending, onSubmit } = useSubmit(reversePaymentAction.bind(null, schoolId, paymentId));
  return (
    <form
      onSubmit={(event) => {
        if (window.confirm(t.confirmReverse)) onSubmit(event);
        else event.preventDefault();
      }}
      aria-label={t.reverse}
      className="flex flex-wrap items-end gap-3"
    >
      <label className={label}>
        {t.reason}
        <input name="reason" required minLength={3} maxLength={500} className={input} />
      </label>
      <button className={button} disabled={pending}>{t.reverse}</button>
      <Result t={t} state={state} pending={pending} />
    </form>
  );
}

export function AdjustForm({ schoolId, invoiceId, t }: { schoolId: string; invoiceId: string; t: T }) {
  const { state, pending, onSubmit } = useSubmit(adjustInvoiceAction.bind(null, schoolId, invoiceId));
  return (
    <form onSubmit={onSubmit} aria-label={t.adjust} className="flex flex-col gap-2">
      <div key={state.ok ?? 0} className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {t.change}
          <select name="direction" className={input}>
            <option value="TAKE_OFF">{t.takeOff}</option>
            <option value="ADD">{t.addTo}</option>
          </select>
        </label>
        <label className={label}>
          {t.amount}
          <input name="amount" required inputMode="decimal" className={input} />
        </label>
        <label className={label}>
          {t.reason}
          <input name="reason" required minLength={3} maxLength={500} className={input} />
        </label>
        <button className={button} disabled={pending}>{t.adjust}</button>
      </div>
      <Result t={t} state={state} pending={pending} />
    </form>
  );
}

export function ArrangementForm({
  schoolId,
  studentId,
  t,
  months,
  defaultUntil,
}: Ids & { months: Option[]; defaultUntil: string }) {
  const { state, pending, onSubmit } = useSubmit(createArrangementAction.bind(null, schoolId, studentId));
  const options = months.map((m) => <option key={m.id} value={m.id}>{m.name}</option>);
  return (
    <form onSubmit={onSubmit} aria-label={t.newArrangement} className="flex flex-col gap-2">
      <div key={state.ok ?? 0} className="flex flex-wrap items-end gap-3">
        <label className={label}>
          {t.fromMonth}
          <select name="fromMonth" defaultValue={months[0]?.id} className={input}>{options}</select>
        </label>
        <label className={label}>
          {t.untilMonth}
          <select name="untilMonth" defaultValue={defaultUntil} className={input}>{options}</select>
        </label>
        <label className={label}>
          {t.reason}
          <input name="reason" required minLength={3} maxLength={500} className={input} />
        </label>
        <button className={button} disabled={pending}>{t.newArrangement}</button>
      </div>
      <Result t={t} state={state} pending={pending} />
    </form>
  );
}

export function RevokeArrangementButton({ schoolId, studentId, arrangementId, t }: Ids & { arrangementId: string }) {
  return (
    <RunButton t={t} confirm={t.confirmRevoke} run={() => revokeArrangementAction(schoolId, studentId, arrangementId)}>
      {t.revoke}
    </RunButton>
  );
}
