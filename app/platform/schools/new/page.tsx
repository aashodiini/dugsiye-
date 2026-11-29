import { Suspense } from "react";
import { getMessages } from "@/server/i18n/locale";
import { requirePlatformAdmin } from "@/server/platform/guard";
import { PlatformHeader } from "../../platform-header";
import { NewSchoolForm } from "./new-school-form";

export default function NewSchoolPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col p-6">
      <Suspense fallback={null}>
        <NewSchool />
      </Suspense>
    </main>
  );
}

async function NewSchool() {
  const identity = await requirePlatformAdmin();
  const messages = getMessages(identity.preferredLocale);
  return (
    <>
      <PlatformHeader identity={identity} messages={messages} />
      <h1 className="mb-4 text-xl font-semibold">{messages.platform.newSchool}</h1>
      <NewSchoolForm messages={messages.platform} languages={messages.language} />
    </>
  );
}
