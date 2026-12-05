import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

// The platform audit log (CONTEXT.md). Append-only: the database refuses
// updates and deletes. Write the entry in the same transaction as the action
// it records, so an action is never logged without happening or vice versa.

export type PlatformDb = PrismaClient | Prisma.TransactionClient;

export type PlatformAuditAction =
  | "school.created"
  | "school.suspended"
  | "school.reactivated"
  | "school.archived"
  | "platform_admin.added"
  | "platform_admin.signed_in"
  | "invitation.sent"
  | "invitation.revoked"
  | "membership.suspended"
  | "membership.reactivated";

export type PlatformAuditTarget = "school" | "user" | "invitation" | "membership";

export async function recordPlatformAudit(
  db: PlatformDb,
  entry: {
    actorUserId: string | null;
    action: PlatformAuditAction;
    targetType: PlatformAuditTarget;
    targetId: string;
    reason?: string;
    metadata?: Prisma.InputJsonObject;
  },
): Promise<void> {
  await db.platformAuditLog.create({ data: entry });
}
