import Link from "next/link";
import { Suspense } from "react";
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
