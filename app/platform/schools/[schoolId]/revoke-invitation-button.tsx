"use client";

import { useState, useTransition } from "react";
import { revokeInvitationAction } from "@/app/platform/actions";
import type { Messages } from "@/i18n/messages/en";

export function RevokeInvitationButton({
  invitationId,
  label,
  errors,
}: {
  invitationId: string;
  label: string;
  errors: Messages["platform"]["errors"];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await revokeInvitationAction(invitationId);
            if (result?.error) setError(errors[result.error as keyof typeof errors] ?? errors.UNKNOWN);
          })
        }
        className="rounded-md px-2 py-1 text-xs ring-1 ring-zinc-300 hover:bg-zinc-100 disabled:opacity-50"
      >
        {label}
      </button>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
