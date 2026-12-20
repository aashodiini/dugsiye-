import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { format } from "@/i18n/locales";
import { sectionName } from "@/modules/academics/sections";
import { todayIn } from "@/modules/academics/years";
import { getStudent, studentName } from "@/modules/students/students";
import { getMessages } from "@/server/i18n/locale";
import { requireSchool } from "@/server/tenant/school-context";
import { StudentAccount } from "../../finance/student-account";
import { branchOptions, sectionOptions } from "../options";
import { AddGuardian, EditStudent, EnrollForm, GuardianActions, ReadmitButton, TransferForm, WithdrawForm } from "./panels";

type Props = PageProps<"/school/[schoolId]/students/[studentId]">;

export default function StudentPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Student params={params} />
    </Suspense>
  );
}

async function Student({ params }: Pick<Props, "params">) {
  const { schoolId, studentId } = await params;
  const ctx = await requireSchool(schoolId, "student.read");
  const student = await getStudent(ctx, studentId);
  if (!student) notFound();

  const locale = ctx.identity.preferredLocale;
  const messages = getMessages(locale);
  const t = messages.school.students;
  const name = studentName(student);
  const bilingual = (x: { nameSo: string; nameEn: string }) => (locale === "so" ? x.nameSo : x.nameEn);
  const day = (d: Date) =>
    new Intl.DateTimeFormat(locale === "so" ? "so-SO" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(d);

  const active = student.status === "ACTIVE";
  const canUpdate = ctx.can("student.update");
  const canEnroll = active && ctx.can("enrollment.manage");
  const canTransfer = active && ctx.can("student.transfer");
  const sections = canEnroll || canTransfer ? await sectionOptions(ctx) : [];
  const otherBranches = canTransfer ? (await branchOptions(ctx)).filter((b) => b.id !== student.branchId) : [];
  const ids = { schoolId, studentId, t };
  const card = "flex flex-col gap-3 rounded-xl bg-white p-5 ring-1 ring-zinc-200";

  return (
    <div className="flex flex-col gap-5">
      <Link href={`/school/${schoolId}/students`} className="text-sm text-zinc-600 underline">← {t.title}</Link>
      <div>
        <h1 className="text-xl font-semibold">{name}</h1>
        <p className="text-sm text-zinc-600">
          {student.admissionNumber} · {bilingual(student.branch)} · {t.statuses[student.status]}
        </p>
        {student.status === "WITHDRAWN" && student.leftOn && (
          <p className="mt-1 text-sm text-amber-800">
            {format(t.leftOn, { date: day(student.leftOn), reason: student.leftReason ?? "" })}
          </p>
        )}
      </div>

      <section aria-labelledby="details" className={card}>
        <h2 id="details" className="font-medium">{t.details}</h2>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div><dt className="text-zinc-600">{t.gender}</dt><dd>{t.genders[student.gender]}</dd></div>
          <div><dt className="text-zinc-600">{t.dateOfBirth}</dt><dd>{day(student.dateOfBirth)}</dd></div>
          <div><dt className="text-zinc-600">{t.motherFullName}</dt><dd>{student.motherFullName ?? "—"}</dd></div>
        </dl>
        {canUpdate && (
          <details>
            <summary className="cursor-pointer text-sm underline">{t.edit}</summary>
            <div className="mt-3">
              <EditStudent
                {...ids}
                today={todayIn(ctx.school.timezone)}
                value={{
                  givenName: student.givenName,
                  fatherName: student.fatherName,
                  grandfatherName: student.grandfatherName,
                  greatGrandfatherName: student.greatGrandfatherName,
                  motherFullName: student.motherFullName,
                  gender: student.gender,
                  dateOfBirth: student.dateOfBirth.toISOString().slice(0, 10),
                  admissionNumber: student.admissionNumber,
                }}
              />
            </div>
          </details>
        )}
      </section>

      <section aria-labelledby="guardians" className={card}>
        <h2 id="guardians" className="font-medium">{t.guardians}</h2>
        <ul className="divide-y divide-zinc-100">
          {student.guardians.map((link) => (
            <li key={link.guardianId} className="flex flex-col gap-2 py-3 text-sm first:pt-0">
              <p>
                <span className="font-medium">{link.guardian.fullName}</span>
                {" · "}{t.relationships[link.relationship]}{" · "}
                <a href={`tel:${link.guardian.phoneNumber}`} className="underline">{link.guardian.phoneNumber}</a>
                {link.isPrimaryContact && <Badge>{t.primaryContact}</Badge>}
                {link.isFeePayer && <Badge>{t.feePayer}</Badge>}
              </p>
              {canUpdate && (
                <GuardianActions
                  {...ids}
                  languages={messages.language}
                  guardian={{
                    id: link.guardianId,
                    fullName: link.guardian.fullName,
                    phoneNumber: link.guardian.phoneNumber,
                    preferredLocale: link.guardian.preferredLocale,
                    isPrimaryContact: link.isPrimaryContact,
                    isFeePayer: link.isFeePayer,
                  }}
                />
              )}
            </li>
          ))}
        </ul>
        {canUpdate && (
          <details>
            <summary className="cursor-pointer text-sm underline">{t.addGuardian}</summary>
            <AddGuardian {...ids} languages={messages.language} />
          </details>
        )}
      </section>

      <section aria-labelledby="enrollments" className={card}>
        <h2 id="enrollments" className="font-medium">{t.enrollments}</h2>
        {student.enrollments.length === 0 ? (
          <p className="text-sm text-zinc-600">{t.notEnrolled}</p>
        ) : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {student.enrollments.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-3 py-2">
                <span>
                  <span className="font-medium">{sectionName(e.section.classLevel, e.section.letter, locale)}</span>
                  {" · "}{bilingual(e.section.branch)}{" · "}{e.section.academicYear.name}
                </span>
                <span className="text-zinc-600">
                  {t.enrollmentStatuses[e.status]}{" · "}{day(e.startedOn)}{e.endedOn && ` – ${day(e.endedOn)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
        {canEnroll && <EnrollForm {...ids} sections={sections.filter((s) => s.branchId === student.branchId)} />}
      </section>

      {ctx.can("finance.report.read") && <StudentAccount ctx={ctx} studentId={student.id} active={active} />}

      {otherBranches.length > 0 && (
        <section aria-labelledby="transfer" className={card}>
          <h2 id="transfer" className="font-medium">{t.transfer}</h2>
          <TransferForm {...ids} name={name} branches={otherBranches} sections={sections} />
        </section>
      )}

      {canUpdate && student.status !== "GRADUATED" && (
        <section aria-labelledby="leaving" className={card}>
          <h2 id="leaving" className="font-medium">{active ? t.withdraw : t.readmit}</h2>
          <p className="text-sm text-zinc-600">{active ? t.withdrawHint : t.readmitHint}</p>
          {active ? <WithdrawForm {...ids} name={name} /> : <ReadmitButton {...ids} />}
        </section>
      )}
    </div>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs">{children}</span>;
}
