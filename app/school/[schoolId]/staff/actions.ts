"use server";

import { refresh } from "next/cache";
import { inviteStaff, revokeStaffInvitation, setEmployeeNumber, setMembershipStatus, StaffError } from "@/modules/staff/staff";
import type { Permission } from "@/modules/authorization/permissions";
import { requireSchool, type SchoolContext } from "@/server/tenant/school-context";

// Each action re-runs the full School guard with the permission it needs.

export type ActionState = { error?: string; ok?: number; contact?: string } | undefined;

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function run(
  schoolId: string,
  permission: Permission,
  work: (ctx: SchoolContext) => Promise<ActionState | void>,
): Promise<ActionState> {
  const ctx = await requireSchool(schoolId, permission);
  let result: ActionState | void;
  try {
    result = await work(ctx);
  } catch (error) {
    if (error instanceof StaffError) return { error: error.code };
    throw error;
  }
  refresh();
  return { ok: Date.now(), ...result };
}

export async function inviteStaffAction(schoolId: string, _prev: ActionState, form: FormData) {
  return run(schoolId, "user.invite", async (ctx) => {
    const invitation = await inviteStaff(ctx, {
      inviteeName: text(form, "name"),
      phoneNumber: text(form, "phone") || undefined,
      email: text(form, "email") || undefined,
      role: text(form, "role") as "TEACHER",
      branchIds: form.getAll("branchId").map(String),
    });
    return { contact: invitation.phoneNumber ?? invitation.email ?? "" };
  });
}

export async function revokeInvitationAction(schoolId: string, invitationId: string) {
  return run(schoolId, "user.invite", (ctx) => revokeStaffInvitation(ctx, invitationId));
}

export async function setMembershipStatusAction(schoolId: string, membershipId: string, change: "suspend" | "reactivate") {
  return run(schoolId, "user.deactivate", (ctx) => setMembershipStatus(ctx, membershipId, change));
}

export async function setEmployeeNumberAction(schoolId: string, membershipId: string, _prev: ActionState, form: FormData) {
  return run(schoolId, "user.invite", (ctx) => setEmployeeNumber(ctx, membershipId, text(form, "employeeNumber")));
}
