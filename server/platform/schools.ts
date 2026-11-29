import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { LOCALES } from "@/i18n/locales";
import { recordPlatformAudit } from "@/server/platform/audit";
import { platformDb } from "@/server/platform/db";
import { createInvitation, InvitationError } from "@/server/platform/invitations";

// The School registry (CONTEXT.md: School status). Only Platform Super
// Administrators call these; callers must check that first
// (server/platform/guard.ts). Every change is written to the platform audit
// log in the same transaction.

export class SchoolError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

const TIME_ZONES = new Set(Intl.supportedValuesOf("timeZone"));
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{1,29}$/);

const createSchoolInput = z.object({
  name: z.string().trim().min(2).max(200),
  schoolCode: code,
  defaultLocale: z.enum(LOCALES),
  timezone: z.string().refine((tz) => TIME_ZONES.has(tz)),
  firstBranch: z.object({
    code,
    nameSo: z.string().trim().min(1).max(200),
    nameEn: z.string().trim().min(1).max(200),
  }),
  firstAdmin: z.object({
    name: z.string().trim().min(1).max(200),
    contact: z.union([z.object({ phoneNumber: z.string() }), z.object({ email: z.email() })]),
  }),
});

export type CreateSchoolInput = z.input<typeof createSchoolInput>;

// Creates the School, its first Branch, and the invitation for its first
// School Administrator in one transaction (CONTEXT.md: School status).
export async function createSchool(input: CreateSchoolInput, actorUserId: string) {
  const parsed = createSchoolInput.safeParse(input);
  if (!parsed.success) throw new SchoolError("INVALID_INPUT");
  const data = parsed.data;

  try {
    return await platformDb().$transaction(async (tx) => {
      const school = await tx.school.create({
        data: {
          name: data.name,
          schoolCode: data.schoolCode,
          slug: data.schoolCode.toLowerCase(),
          defaultLocale: data.defaultLocale,
          timezone: data.timezone,
          createdById: actorUserId,
          branches: { create: data.firstBranch },
        },
      });
      await createInvitation(
        {
          schoolId: school.id,
          contact: data.firstAdmin.contact,
          inviteeName: data.firstAdmin.name,
          role: "SCHOOL_ADMIN",
          invitedById: actorUserId,
        },
        tx,
      );
      await recordPlatformAudit(tx, {
        actorUserId,
        action: "school.created",
        targetType: "school",
        targetId: school.id,
        metadata: { name: school.name, schoolCode: school.schoolCode },
      });
      return school;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new SchoolError("SCHOOL_CODE_TAKEN");
    }
    if (error instanceof InvitationError) throw new SchoolError(`ADMIN_${error.code}`);
    throw error;
  }
}

type Status = "ACTIVE" | "SUSPENDED" | "ARCHIVED";

// Allowed status changes. Archiving only happens from SUSPENDED, so it is
// always a deliberate second step; an archived School never comes back.
const TRANSITIONS = {
  suspend: { from: "ACTIVE", to: "SUSPENDED", action: "school.suspended", reasonRequired: true },
  reactivate: { from: "SUSPENDED", to: "ACTIVE", action: "school.reactivated", reasonRequired: false },
  archive: { from: "SUSPENDED", to: "ARCHIVED", action: "school.archived", reasonRequired: true },
} as const satisfies Record<string, { from: Status; to: Status; action: string; reasonRequired: boolean }>;

export type SchoolTransition = keyof typeof TRANSITIONS;

export async function changeSchoolStatus(input: {
  schoolId: string;
  transition: SchoolTransition;
  reason?: string;
  actorUserId: string;
}): Promise<void> {
  const rule = TRANSITIONS[input.transition];
  const reason = input.reason?.trim() || undefined;
  if (rule.reasonRequired && !reason) throw new SchoolError("REASON_REQUIRED");

  await platformDb().$transaction(async (tx) => {
    // Conditional update: two administrators acting at once can't both win.
    const { count } = await tx.school.updateMany({
      where: { id: input.schoolId, status: rule.from },
      data: { status: rule.to },
    });
    if (count === 0) throw new SchoolError("INVALID_TRANSITION");
    await recordPlatformAudit(tx, {
      actorUserId: input.actorUserId,
      action: rule.action,
      targetType: "school",
      targetId: input.schoolId,
      reason,
    });
  });
}

export async function listSchools() {
  return platformDb().school.findMany({
    orderBy: [{ status: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      schoolCode: true,
      status: true,
      createdAt: true,
      _count: { select: { branches: true, memberships: { where: { status: "ACTIVE" } } } },
    },
  });
}

export async function getSchoolDetail(schoolId: string) {
  if (!z.uuid().safeParse(schoolId).success) return null;
  const db = platformDb();
  const school = await db.school.findUnique({
    where: { id: schoolId },
    include: {
      branches: { orderBy: { code: "asc" } },
      memberships: {
        where: { role: "SCHOOL_ADMIN" },
        select: { id: true, status: true, user: { select: { name: true, phoneNumber: true } } },
      },
      invitations: {
        where: { status: "PENDING", expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!school) return null;
  const history = await db.platformAuditLog.findMany({
    where: { targetType: "school", targetId: schoolId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return { ...school, history };
}
