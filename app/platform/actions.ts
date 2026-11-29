"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { InvitationError, revokeInvitation } from "@/server/platform/invitations";
import { requirePlatformAdmin } from "@/server/platform/guard";
import { changeSchoolStatus, createSchool, SchoolError, type SchoolTransition } from "@/server/platform/schools";

// Platform actions. Each one re-checks that the caller is a Platform Super
// Administrator: an action is a public endpoint, whatever page shows it.

export type ActionState = { error?: string } | undefined;

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function errorCode(error: unknown): string {
  if (error instanceof SchoolError || error instanceof InvitationError) return error.code;
  throw error;
}

export async function createSchoolAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const phone = text(form, "adminPhone");
  let schoolId: string;
  try {
    const school = await createSchool(
      {
        name: text(form, "name"),
        schoolCode: text(form, "schoolCode"),
        defaultLocale: text(form, "defaultLocale") as "so" | "en",
        timezone: text(form, "timezone"),
        firstBranch: {
          code: text(form, "branchCode"),
          nameSo: text(form, "branchNameSo"),
          nameEn: text(form, "branchNameEn"),
        },
        firstAdmin: {
          name: text(form, "adminName"),
          contact: phone ? { phoneNumber: phone } : { email: text(form, "adminEmail") },
        },
      },
      admin.id,
    );
    schoolId = school.id;
  } catch (error) {
    return { error: errorCode(error) };
  }
  redirect(`/platform/schools/${schoolId}`);
}

export async function changeSchoolStatusAction(
  schoolId: string,
  transition: SchoolTransition,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  try {
    await changeSchoolStatus({ schoolId, transition, reason: text(form, "reason"), actorUserId: admin.id });
  } catch (error) {
    return { error: errorCode(error) };
  }
  refresh();
}

export async function revokeInvitationAction(invitationId: string): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  try {
    await revokeInvitation({ invitationId, actorUserId: admin.id });
  } catch (error) {
    return { error: errorCode(error) };
  }
  refresh();
}
