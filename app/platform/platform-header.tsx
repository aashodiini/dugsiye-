import Link from "next/link";
import { LanguageSwitcher } from "@/app/language-switcher";
import { SignOutButton } from "@/app/sign-out-button";
import { format } from "@/i18n/locales";
import type { Messages } from "@/i18n/messages/en";
import type { Identity } from "@/server/auth/session";

export function PlatformHeader({ identity, messages }: { identity: Identity; messages: Messages }) {
  return (
    <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
      <div>
        <Link href="/platform" className="text-lg font-semibold">
          {messages.platform.title}
        </Link>
        <p className="text-sm text-zinc-600">{format(messages.home.signedInAs, { name: identity.name })}</p>
      </div>
      <div className="flex items-center gap-3">
        <LanguageSwitcher current={identity.preferredLocale} messages={messages.language} />
        <SignOutButton label={messages.home.signOut} redirectTo="/platform/sign-in" />
      </div>
    </header>
  );
}

const STATUS_STYLE = {
  ACTIVE: "bg-emerald-100 text-emerald-800",
  SUSPENDED: "bg-amber-100 text-amber-900",
  ARCHIVED: "bg-zinc-200 text-zinc-700",
} as const;

export function StatusBadge({
  status,
  messages,
}: {
  status: keyof typeof STATUS_STYLE;
  messages: Messages["platform"]["status"];
}) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
      {messages[status]}
    </span>
  );
}

export function formatDate(date: Date, locale: "so" | "en") {
  return new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Mogadishu",
  }).format(date);
}
