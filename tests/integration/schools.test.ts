import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectSchoolDb } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";
import { createInvitation, InvitationError, revokeInvitation } from "@/server/platform/invitations";
import { changeSchoolStatus, createSchool, SchoolError, type CreateSchoolInput } from "@/server/platform/schools";
import { checkSchoolAccess } from "@/server/tenant/school-access";

// Step 3: the School registry, status changes, the per-request access check,
// and the platform audit log (CONTEXT.md).

const run = randomUUID().slice(0, 6).toUpperCase();
let actorId: string;
let codeCounter = 0;

function input(overrides: Partial<CreateSchoolInput> = {}): CreateSchoolInput {
  codeCounter++;
  return {
    name: `Dugsiga Test ${run} ${codeCounter}`,
    schoolCode: `T${run}${codeCounter}`,
    defaultLocale: "so",
    timezone: "Africa/Mogadishu",
    firstBranch: { code: "MAIN", nameSo: "Xarunta", nameEn: "Main" },
    firstAdmin: { name: "Maamule", contact: { phoneNumber: `+25261${randomInt(1_000_000, 9_999_999)}` } },
    ...overrides,
  };
}

async function auditFor(targetId: string) {
  return platformDb().platformAuditLog.findMany({ where: { targetId }, orderBy: { createdAt: "asc" } });
}

beforeAll(async () => {
  actorId = (
    await platformDb().user.create({
      data: { id: `actor-${run}`, name: "Platform Admin", email: `actor-${run}@example.com` },
    })
  ).id;
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("createSchool", () => {
  it("creates the School, its first Branch, and the first admin's invitation, and logs it", async () => {
    const school = await createSchool(input({ schoolCode: ` t${run}x ` }), actorId);
    expect(school).toMatchObject({ status: "ACTIVE", schoolCode: `T${run}X`, slug: `t${run.toLowerCase()}x` });

    const db = platformDb();
    const branches = await db.branch.findMany({ where: { schoolId: school.id } });
    expect(branches.map((b) => b.code)).toEqual(["MAIN"]);
    const [invitation] = await db.invitation.findMany({ where: { schoolId: school.id } });
    expect(invitation).toMatchObject({ role: "SCHOOL_ADMIN", status: "PENDING", invitedById: actorId });

    const actions = (await auditFor(school.id)).map((e) => e.action);
    expect(actions).toEqual(["school.created"]);
    expect((await auditFor(invitation.id)).map((e) => e.action)).toEqual(["invitation.sent"]);
  });

  it("creates nothing at all when any part fails", async () => {
    const bad = input({ firstAdmin: { name: "Maamule", contact: { phoneNumber: "not a phone" } } });
    await expect(createSchool(bad, actorId)).rejects.toThrow(new SchoolError("ADMIN_INVALID_CONTACT"));
    expect(await platformDb().school.findUnique({ where: { schoolCode: bad.schoolCode.toUpperCase() } })).toBeNull();
  });

  it("refuses a School code that is already taken", async () => {
    const first = input();
    await createSchool(first, actorId);
    await expect(createSchool({ ...input(), schoolCode: first.schoolCode }, actorId)).rejects.toThrow(
      new SchoolError("SCHOOL_CODE_TAKEN"),
    );
  });

  it("refuses an unknown time zone", async () => {
    await expect(createSchool(input({ timezone: "Mars/Olympus" }), actorId)).rejects.toThrow(
      new SchoolError("INVALID_INPUT"),
    );
  });
});

describe("School status", () => {
  it("suspends, reactivates, and archives only along the allowed path, logging each step", async () => {
    const { id } = await createSchool(input(), actorId);

    await expect(changeSchoolStatus({ schoolId: id, transition: "archive", reason: "x", actorUserId: actorId }))
      .rejects.toThrow(new SchoolError("INVALID_TRANSITION"));
    await expect(changeSchoolStatus({ schoolId: id, transition: "suspend", actorUserId: actorId }))
      .rejects.toThrow(new SchoolError("REASON_REQUIRED"));

    await changeSchoolStatus({ schoolId: id, transition: "suspend", reason: "Unpaid", actorUserId: actorId });
    await changeSchoolStatus({ schoolId: id, transition: "reactivate", actorUserId: actorId });
    await changeSchoolStatus({ schoolId: id, transition: "suspend", reason: "Closing", actorUserId: actorId });
    await changeSchoolStatus({ schoolId: id, transition: "archive", reason: "Closed", actorUserId: actorId });
    await expect(changeSchoolStatus({ schoolId: id, transition: "reactivate", actorUserId: actorId }))
      .rejects.toThrow(new SchoolError("INVALID_TRANSITION"));

    const log = await auditFor(id);
    expect(log.map((e) => [e.action, e.reason])).toEqual([
      ["school.created", null],
      ["school.suspended", "Unpaid"],
      ["school.reactivated", null],
      ["school.suspended", "Closing"],
      ["school.archived", "Closed"],
    ]);
  });
});

describe("checkSchoolAccess", () => {
  it("locks everyone out of a suspended School on the next request, and back in on reactivation", async () => {
    const { id } = await createSchool(input(), actorId);
    const member = await platformDb().user.create({
      data: { id: `member-${run}`, name: "Member", email: `member-${run}@example.com` },
    });
    await platformDb().schoolMembership.create({
      data: { schoolId: id, userId: member.id, role: "TEACHER", status: "ACTIVE" },
    });

    expect(await checkSchoolAccess(member.id, id)).toMatchObject({ ok: true, role: "TEACHER" });
    await changeSchoolStatus({ schoolId: id, transition: "suspend", reason: "Audit", actorUserId: actorId });
    expect(await checkSchoolAccess(member.id, id)).toEqual({ ok: false, reason: "SCHOOL_SUSPENDED" });
    await changeSchoolStatus({ schoolId: id, transition: "reactivate", actorUserId: actorId });
    expect(await checkSchoolAccess(member.id, id)).toMatchObject({ ok: true });

    expect(await checkSchoolAccess(actorId, id)).toEqual({ ok: false, reason: "NOT_A_MEMBER" });
    expect(await checkSchoolAccess(member.id, "not-a-uuid")).toEqual({ ok: false, reason: "NOT_A_MEMBER" });
  });
});

describe("invitations", () => {
  it("refuses a second pending invitation for the same contact, and logs revocation", async () => {
    const school = await createSchool(input(), actorId);
    const phoneNumber = `+25261${randomInt(1_000_000, 9_999_999)}`;
    const invite = () =>
      createInvitation({
        schoolId: school.id,
        contact: { phoneNumber },
        inviteeName: "Teacher",
        role: "TEACHER",
        invitedById: actorId,
      });
    const first = await invite();
    await expect(invite()).rejects.toThrow(new InvitationError("ALREADY_INVITED"));

    await revokeInvitation({ invitationId: first.id, actorUserId: actorId, reason: "Wrong number" });
    await expect(revokeInvitation({ invitationId: first.id, actorUserId: actorId })).rejects.toThrow(
      new InvitationError("NOT_PENDING"),
    );
    expect((await auditFor(first.id)).map((e) => [e.action, e.reason])).toEqual([
      ["invitation.sent", null],
      ["invitation.revoked", "Wrong number"],
    ]);
    await expect(invite()).resolves.toMatchObject({ status: "PENDING" });
  });
});

describe("platform audit log", () => {
  it("cannot be changed or deleted, even by the platform role", async () => {
    const [entry] = await platformDb().platformAuditLog.findMany({ take: 1 });
    await expect(
      platformDb().platformAuditLog.update({ where: { id: entry.id }, data: { reason: "rewritten" } }),
    ).rejects.toThrow();
    await expect(platformDb().platformAuditLog.delete({ where: { id: entry.id } })).rejects.toThrow();
  });
});
