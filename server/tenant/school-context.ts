import "server-only";
import { notFound, redirect } from "next/navigation";
import { roleCan, type Permission } from "@/modules/authorization/permissions";
import { requireIdentity, type Identity } from "@/server/auth/session";
import { platformDb } from "@/server/platform/db";
import { checkSchoolAccess } from "@/server/tenant/school-access";

// The gate for every School page and action (spec §3.3, steps 1–4):
// session → membership, School and membership status (re-read every request)
// → role permission. Domain services then check scope (Branch, assignment).
// Deny by default: a missing or unknown permission refuses.

export type SchoolContext = {
  identity: Identity;
  school: { id: string; name: string; defaultLocale: "so" | "en"; timezone: string };
  membershipId: string;
  role: "SCHOOL_ADMIN" | "REGISTRAR" | "ACCOUNTANT" | "TEACHER";
  branchIds: string[]; // empty means School-wide
  can: (permission: Permission) => boolean;
};

export type SchoolAuthorization =
  | { ok: true; context: Omit<SchoolContext, "identity"> }
  | { ok: false; reason: "NOT_A_MEMBER" | "UNAVAILABLE" | "FORBIDDEN" };

// Testable core: no request APIs.
export async function authorizeSchool(
  userId: string,
  schoolId: string,
  permission?: Permission,
): Promise<SchoolAuthorization> {
  const access = await checkSchoolAccess(userId, schoolId);
  if (!access.ok) return { ok: false, reason: access.reason === "NOT_A_MEMBER" ? "NOT_A_MEMBER" : "UNAVAILABLE" };
  if (permission && !roleCan(access.role, permission)) return { ok: false, reason: "FORBIDDEN" };

  const school = await platformDb().school.findUniqueOrThrow({
    where: { id: schoolId },
    select: { id: true, name: true, defaultLocale: true, timezone: true },
  });
  const role = access.role;
  return {
    ok: true,
    context: {
      school,
      membershipId: access.membershipId,
      role,
      branchIds: access.branchIds,
      can: (p) => roleCan(role, p),
    },
  };
}

// For pages and server actions. Strangers and missing permissions get a 404,
// so School pages aren't advertised; a suspended School or membership sends the
// person home, where only Schools they can use are listed.
export async function requireSchool(schoolId: string, permission?: Permission): Promise<SchoolContext> {
  const identity = await requireIdentity();
  const result = await authorizeSchool(identity.id, schoolId, permission);
  if (!result.ok) {
    if (result.reason === "UNAVAILABLE") redirect("/");
    notFound();
  }
  return { identity, ...result.context };
}

// Is this Branch inside the membership's branch scope? (CONTEXT.md: Branch scope)
export function inBranchScope(context: Pick<SchoolContext, "branchIds">, branchId: string): boolean {
  return context.branchIds.length === 0 || context.branchIds.includes(branchId);
}
