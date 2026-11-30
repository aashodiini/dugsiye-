"use client";

import { useState, useTransition } from "react";
import { format } from "@/i18n/locales";
import type { Messages } from "@/i18n/messages/en";
import { addSectionAction, deleteSectionAction, type ActionState } from "./actions";

type T = Messages["school"]["sections"];

function useAction(t: T) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<ActionState>) =>
    startTransition(async () => {
      const result = await action();
      setError(result?.error ? (t.errors[result.error as keyof T["errors"]] ?? t.errors.UNKNOWN) : null);
    });
  return { pending, error, run };
}

export function AddSectionButton({
  schoolId,
  branchId,
  academicYearId,
  classLevelId,
  t,
}: {
  schoolId: string;
  branchId: string;
  academicYearId: string;
  classLevelId: string;
  t: T;
}) {
  const { pending, error, run } = useAction(t);
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => addSectionAction(schoolId, { branchId, academicYearId, classLevelId }))}
        className="rounded-md px-2 py-1 text-xs ring-1 ring-zinc-300 hover:bg-zinc-100 disabled:opacity-40"
      >
        + {t.add}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

export function SectionChip({
  schoolId,
  sectionId,
  name,
  manage,
  t,
}: {
  schoolId: string;
  sectionId: string;
  name: string;
  manage: boolean;
  t: T;
}) {
  const { pending, error, run } = useAction(t);
  return (
    <span className="flex items-center gap-1">
      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 py-0.5 pl-2.5 pr-1 text-sm">
        {name}
        {manage && (
          <button
            type="button"
            disabled={pending}
            aria-label={format(t.delete, { name })}
            onClick={() => run(() => deleteSectionAction(schoolId, sectionId))}
            className="rounded-full px-1.5 text-zinc-500 hover:bg-red-100 hover:text-red-700 disabled:opacity-40"
          >
            ×
          </button>
        )}
      </span>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
