import "server-only";
import { isPlaceholderEmail } from "@/server/auth/identity";
import { platformDb } from "@/server/platform/db";

// Who works at a School, with the names and contacts that live on identities
// (a platform table the School role can't read). Callers must have checked
// the School guard with "user.read" first (modules/staff).

export async function listSchoolMembers(schoolId: string) {
  const members = await platformDb().schoolMembership.findMany({
    where: { schoolId },
    orderBy: [{ status: "asc" }, { role: "asc" }, { user: { name: "asc" } }],
    select: {
      id: true,
      userId: true,
      role: true,
      status: true,
      branches: { select: { branchId: true } },
      user: { select: { name: true, phoneNumber: true, email: true } },
    },
  });
  return members.map((m) => ({
    membershipId: m.id,
    userId: m.userId,
    role: m.role,
    status: m.status,
    branchIds: m.branches.map((b) => b.branchId),
    name: m.user.name,
    phoneNumber: m.user.phoneNumber,
    email: isPlaceholderEmail(m.user.email) ? null : m.user.email,
  }));
}

export async function listPendingInvitations(schoolId: string) {
  return platformDb().invitation.findMany({
    where: { schoolId, status: "PENDING", expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
}
