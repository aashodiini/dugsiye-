import Link from "next/link";
import { Suspense } from "react";
import { format } from "@/i18n/locales";
import { admissionStatus } from "@/modules/academics/enrollment-periods";
import { todayIn } from "@/modules/academics/years";
import { suggestAdmissionNumber } from "@/modules/students/students";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { branchOptions, sectionOptions } from "../options";
import { RegisterForm } from "./register-form";

export default function NewStudentPage({ params }: PageProps<"/school/[schoolId]/students/new">) {
  return (
    <Suspense fallback={null}>
      <NewStudent params={params} />
    </Suspense>
  );
}

async function NewStudent({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  const ctx = await requireSchool(schoolId, "student.create");
  const messages = getMessages(ctx.identity.preferredLocale);
  const t = messages.school.students;

  const { open, nextStart } = await admissionStatus(ctx);
  if (!open) {
    const day = new Intl.DateTimeFormat(ctx.identity.preferredLocale === "so" ? "so-SO" : "en-GB", {
      dateStyle: "long",
      timeZone: "UTC",
    });
    return (
      <div className="flex flex-col gap-5">
        <Link href={`/school/${schoolId}/students`} className="text-sm text-zinc-600 underline">← {t.title}</Link>
        <h1 className="text-xl font-semibold">{t.register}</h1>
        <p className="rounded-xl bg-amber-50 p-5 text-sm ring-1 ring-amber-200">
          {t.errors.REGISTRATION_CLOSED}{" "}
          {nextStart ? format(t.opensOn, { date: day.format(nextStart) }) : t.noPeriodPlanned}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Link href={`/school/${schoolId}/students`} className="text-sm text-zinc-600 underline">← {t.title}</Link>
      <h1 className="text-xl font-semibold">{t.register}</h1>
      <RegisterForm
        schoolId={schoolId}
        branches={await branchOptions(ctx)}
        sections={await sectionOptions(ctx)}
        suggested={await suggestAdmissionNumber(ctx)}
        today={todayIn(ctx.school.timezone)}
        languages={messages.language}
        t={t}
      />
    </div>
  );
}
