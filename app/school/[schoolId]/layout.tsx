import Link from "next/link";
import { Suspense } from "react";
import { LanguageSwitcher } from "@/app/language-switcher";
import { SignOutButton } from "@/app/sign-out-button";
import { format } from "@/i18n/locales";
import type { Permission } from "@/modules/authorization/permissions";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";

// Every page under /school/[schoolId] sits inside this layout, but each page
// and action still calls requireSchool() itself: a layout doesn't re-run on
// every navigation, and it never protects server actions.

type NavItem = { key: "overview" | "students" | "academicYears" | "structure" | "sections" | "teaching" | "calendar" | "staff" | "invoices" | "debts" | "cash" | "fees"; href: string; permission?: Permission };

export default function SchoolLayout({ children, params }: LayoutProps<"/school/[schoolId]">) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col p-6">
      <Suspense fallback={<div className="h-16" />}>
        <SchoolHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function SchoolHeader({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  const ctx = await requireSchool(schoolId);
  const messages = getMessages(ctx.identity.preferredLocale);
  const nav: NavItem[] = [
    { key: "overview", href: `/school/${schoolId}` },
    { key: "students", href: `/school/${schoolId}/students`, permission: "student.read" },
    { key: "invoices", href: `/school/${schoolId}/finance/invoices`, permission: "finance.report.read" },
    { key: "debts", href: `/school/${schoolId}/finance/debts`, permission: "finance.report.read" },
    { key: "cash", href: `/school/${schoolId}/finance/cash`, permission: "finance.report.read" },
    { key: "fees", href: `/school/${schoolId}/finance/fees`, permission: "finance.report.read" },
    { key: "academicYears", href: `/school/${schoolId}/academic-years`, permission: "academic.read" },
    { key: "structure", href: `/school/${schoolId}/structure`, permission: "academic.read" },
    { key: "sections", href: `/school/${schoolId}/sections`, permission: "academic.read" },
    { key: "teaching", href: `/school/${schoolId}/teaching`, permission: "academic.read" },
    { key: "calendar", href: `/school/${schoolId}/calendar`, permission: "academic.read" },
    { key: "staff", href: `/school/${schoolId}/staff`, permission: "user.read" },
  ];

  return (
    <header className="mb-6 flex flex-col gap-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-zinc-600 underline">← {messages.school.allSchools}</Link>
          <p className="text-lg font-semibold">{ctx.school.name}</p>
          <p className="text-sm text-zinc-600">
            {format(messages.home.signedInAs, { name: ctx.identity.name })} · {messages.roles[ctx.role]}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <LanguageSwitcher current={ctx.identity.preferredLocale} messages={messages.language} />
          <SignOutButton label={messages.home.signOut} />
        </div>
      </div>
      <nav className="flex flex-wrap gap-1 border-b border-zinc-200 text-sm">
        {nav
          .filter((item) => !item.permission || ctx.can(item.permission))
          .map((item) => (
            <Link key={item.key} href={item.href} className="rounded-t-md px-3 py-2 hover:bg-zinc-100">
              {messages.school.nav[item.key]}
            </Link>
          ))}
      </nav>
    </header>
  );
}
