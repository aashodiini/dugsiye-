import "server-only";
import { z } from "zod";
import type { Permission } from "@/modules/authorization/permissions";
import { forSchool } from "@/server/database/school";
import { dbErrorCode } from "@/server/database/errors";
import { recordPlatformAudit } from "@/server/platform/audit";
import { platformDb } from "@/server/platform/db";
import { normalizeEmail, normalizePhone } from "@/server/auth/identity";
import { createInvitation, InvitationError, revokeInvitation, type Contact } from "@/server/platform/invitations";
import { listPendingInvitations, listSchoolMembers } from "@/server/platform/staff-directory";
import type { SchoolContext } from "@/server/tenant/school-context";

// Staff management from a School's own pages (CONTEXT.md: Membership,
// Invitation, staff profile). Memberships and invitations are platform
// records, so this module goes through the platform services, always filtered
// to ctx.school.id; staff profiles are School-owned and go through forSchool.

export class StaffError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

type Ctx = Pick<SchoolContext, "school" | "can" | "membershipId"> & { identity: { id: string } };

function require(ctx: Ctx, permission: Permission) {
  if (!ctx.can(permission)) throw new StaffError("FORBIDDEN");
}

const uuid = z.uuid();

export async function listStaff(ctx: Ctx) {
  require(ctx, "user.read");
  const [members, profiles] = [
    await listSchoolMembers(ctx.school.id),
    await forSchool(ctx.school.id, (db) => db.staffProfile.findMany()),
  ];
  const employeeNumbers = new Map(profiles.map((p) => [p.membershipId, p.employeeNumber]));
  return members.map((m) => ({ ...m, employeeNumber: employeeNumbers.get(m.membershipId) ?? null }));
}

export async function listInvitations(ctx: Ctx) {
  require(ctx, "user.read");
  return listPendingInvitations(ctx.school.id);
}

const inviteInput = z.object({
  inviteeName: z.string().trim().min(1).max(200),
  phoneNumber: z.string().trim().optional(),
  email: z.string().trim().optional(),
  role: z.enum(["SCHOOL_ADMIN", "REGISTRAR", "ACCOUNTANT", "TEACHER"]),
  branchIds: z.array(uuid).default([]),
});

export async function inviteStaff(ctx: Ctx, input: z.input<typeof inviteInput>) {
  require(ctx, "user.invite");
  const parsed = inviteInput.safeParse(input);
  if (!parsed.success) throw new StaffError("INVALID_INPUT");
  const { inviteeName, phoneNumber, email, role, branchIds } = parsed.data;
  const contact: Contact | null = phoneNumber ? { phoneNumber } : email ? { email } : null;
  if (!contact) throw new StaffError("INVALID_CONTACT");

  // Already a member here? Then this is not an invitation but a status change.
  const phone = "phoneNumber" in contact ? normalizePhone(contact.phoneNumber) : null;
  const mail = "email" in contact ? normalizeEmail(contact.email) : null;
  const members = await listSchoolMembers(ctx.school.id);
  if (members.some((m) => (phone && m.phoneNumber === phone) || (mail && m.email === mail))) {
    throw new StaffError("ALREADY_MEMBER");
  }

  try {
    return await createInvitation({
      schoolId: ctx.school.id,
      contact,
      inviteeName,
      role,
      branchIds: role === "SCHOOL_ADMIN" ? [] : branchIds,
      invitedById: ctx.identity.id,
    });
  } catch (error) {
    if (error instanceof InvitationError) {
      throw new StaffError(error.code === "INVALID_CONTACT" ? "INVALID_CONTACT" : error.code);
    }
    throw error;
  }
}

export async function revokeStaffInvitation(ctx: Ctx, invitationId: string) {
  require(ctx, "user.invite");
  if (!uuid.safeParse(invitationId).success) throw new StaffError("INVALID_INPUT");
  try {
    await revokeInvitation({ invitationId, actorUserId: ctx.identity.id, schoolId: ctx.school.id });
  } catch (error) {
    if (error instanceof InvitationError) throw new StaffError(error.code);
    throw error;
  }
}

// Suspends or reactivates a membership. Nobody can suspend themselves, and the
// last active School Administrator can't be suspended, so a School can't lock
// itself out. The admin rows are locked first so two administrators suspending
// each other at once can't both succeed.
export async function setMembershipStatus(ctx: Ctx, membershipId: string, change: "suspend" | "reactivate") {
  require(ctx, "user.deactivate");
  if (!uuid.safeParse(membershipId).success) throw new StaffError("INVALID_INPUT");
  if (change === "suspend" && membershipId === ctx.membershipId) throw new StaffError("CANNOT_SUSPEND_SELF");

  await platformDb().$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id FROM school_membership
      WHERE school_id = ${ctx.school.id}::uuid AND role = 'SCHOOL_ADMIN' AND status = 'ACTIVE'
      FOR UPDATE`;
    const membership = await tx.schoolMembership.findFirst({ where: { id: membershipId, schoolId: ctx.school.id } });
    if (!membership) throw new StaffError("NOT_FOUND");
    if (membership.status === "REVOKED") throw new StaffError("REVOKED");

    if (change === "suspend") {
      if (membership.status !== "ACTIVE") throw new StaffError("NOT_ACTIVE");
      if (membership.role === "SCHOOL_ADMIN") {
        const activeAdmins = await tx.schoolMembership.count({
          where: { schoolId: ctx.school.id, role: "SCHOOL_ADMIN", status: "ACTIVE" },
        });
        if (activeAdmins <= 1) throw new StaffError("LAST_ADMIN");
      }
    } else if (membership.status !== "SUSPENDED") {
      throw new StaffError("NOT_SUSPENDED");
    }

    await tx.schoolMembership.update({
      where: { id: membershipId },
      data: { status: change === "suspend" ? "SUSPENDED" : "ACTIVE" },
    });
    await recordPlatformAudit(tx, {
      actorUserId: ctx.identity.id,
      action: change === "suspend" ? "membership.suspended" : "membership.reactivated",
      targetType: "membership",
      targetId: membershipId,
      metadata: { schoolId: ctx.school.id },
    });
  });
}

const employeeNumber = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9/-]{0,29}$/);

// Sets or clears (empty string) a member's employee number.
export async function setEmployeeNumber(ctx: Ctx, membershipId: string, value: string) {
  require(ctx, "user.invite");
  if (!uuid.safeParse(membershipId).success) throw new StaffError("INVALID_INPUT");
  const trimmed = value.trim();
  if (trimmed && !employeeNumber.safeParse(trimmed).success) throw new StaffError("INVALID_INPUT");
  try {
    await forSchool(ctx.school.id, async (db) => {
      if (!(await db.schoolMembership.findUnique({ where: { id: membershipId } }))) throw new StaffError("NOT_FOUND");
      await db.staffProfile.upsert({
        where: { membershipId },
        create: { membershipId, employeeNumber: trimmed || null },
        update: { employeeNumber: trimmed || null },
      });
    });
  } catch (error) {
    if (error instanceof StaffError) throw error;
    if (dbErrorCode(error) === "23505") throw new StaffError("EMPLOYEE_NUMBER_TAKEN");
    throw error;
  }
}
