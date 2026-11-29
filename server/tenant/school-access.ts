import "server-only";
import { z } from "zod";
import type { SchoolRole } from "@/generated/prisma/client";
import { platformDb } from "@/server/platform/db";

// Tenant resolution (spec §3.3 steps 2–3): may this identity work in this
// School right now? Re-read on every request, never cached, so suspending a
// School or a membership takes effect on the very next request
// (CONTEXT.md: School status). Branch scope and resource rules are checked
// later by the domain service.

export type SchoolAccess =
  | {
      ok: true;
      schoolId: string;
      membershipId: string;
      role: SchoolRole;
      branchIds: string[]; // empty means School-wide
    }
  | { ok: false; reason: "NOT_A_MEMBER" | "SCHOOL_SUSPENDED" | "SCHOOL_ARCHIVED" | "MEMBERSHIP_INACTIVE" };

export async function checkSchoolAccess(userId: string, schoolId: string): Promise<SchoolAccess> {
  if (!z.uuid().safeParse(schoolId).success) return { ok: false, reason: "NOT_A_MEMBER" };
  const membership = await platformDb().schoolMembership.findUnique({
    where: { userId_schoolId: { userId, schoolId } },
    select: {
      id: true,
      role: true,
      status: true,
      school: { select: { status: true } },
      branches: { select: { branchId: true } },
    },
  });
  if (!membership) return { ok: false, reason: "NOT_A_MEMBER" };
  if (membership.school.status === "SUSPENDED") return { ok: false, reason: "SCHOOL_SUSPENDED" };
  if (membership.school.status === "ARCHIVED") return { ok: false, reason: "SCHOOL_ARCHIVED" };
  if (membership.status !== "ACTIVE") return { ok: false, reason: "MEMBERSHIP_INACTIVE" };
  return {
    ok: true,
    schoolId,
    membershipId: membership.id,
    role: membership.role,
    branchIds: membership.branches.map((b) => b.branchId),
  };
}
