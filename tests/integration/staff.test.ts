import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roleCan, type Permission } from "@/modules/authorization/permissions";
import {
  inviteStaff,
  listInvitations,
  listStaff,
  revokeStaffInvitation,
  setEmployeeNumber,
  setMembershipStatus,
  StaffError,
} from "@/modules/staff/staff";
import { disconnectSchoolDb } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";
import { checkSchoolAccess } from "@/server/tenant/school-access";

// Staff management from a School's own pages: inviting, suspending and
// reactivating without ever locking the School out, and employee numbers.

const run = randomUUID().slice(0, 8);
type Ctx = Parameters<typeof listStaff>[0];
type Role = "SCHOOL_ADMIN" | "REGISTRAR" | "ACCOUNTANT" | "TEACHER";
const phone = () => `+25261${randomInt(1_000_000, 9_999_999)}`;
const rejectsWith = (promise: Promise<unknown>, code: string) => expect(promise).rejects.toThrow(new StaffError(code));

let schoolId: string;
let otherSchoolId: string;
let branchId: string;
const people: Record<string, { userId: string; membershipId: string; ctx: Ctx }> = {};

async function addMember(tag: string, role: Role, inSchool = () => schoolId) {
  const db = platformDb();
  const user = await db.user.create({
    data: { id: `${tag}-${run}`, name: `${tag} name`, email: `${tag}-${run}@example.com`, phoneNumber: phone() },
  });
  const sid = inSchool();
  const membership = await db.schoolMembership.create({ data: { schoolId: sid, userId: user.id, role, status: "ACTIVE" } });
  const ctx: Ctx = {
    school: { id: sid, name: "x", defaultLocale: "so", timezone: "Africa/Mogadishu" },
    can: (p: Permission) => roleCan(role, p),
    membershipId: membership.id,
    identity: { id: user.id },
  };
  people[tag] = { userId: user.id, membershipId: membership.id, ctx };
  return people[tag];
}

beforeAll(async () => {
  const db = platformDb();
  const creator = await db.user.create({ data: { id: `staffc-${run}`, name: "C", email: `staffc-${run}@example.com` } });
  const make = (tag: string) =>
    db.school.create({
      data: {
        name: `Staff ${tag} ${run}`,
        slug: `staff-${tag}-${run}`,
        schoolCode: `ST${tag}-${run}`,
        createdById: creator.id,
        branches: { create: { code: "MAIN", nameSo: "Xarunta", nameEn: "Main" } },
      },
      include: { branches: true },
    });
  const [a, b] = await Promise.all([make("a"), make("b")]);
  schoolId = a.id;
  otherSchoolId = b.id;
  branchId = a.branches[0].id;
  await addMember("admin1", "SCHOOL_ADMIN");
  await addMember("teacher", "TEACHER");
  await addMember("registrar", "REGISTRAR");
  await addMember("outsider", "SCHOOL_ADMIN", () => otherSchoolId);
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("listStaff", () => {
  it("lists this School's members with their names and roles, and nobody else's", async () => {
    const staff = await listStaff(people.admin1.ctx);
    expect(staff.map((s) => s.name).sort()).toEqual(["admin1 name", "registrar name", "teacher name"]);
  });

  it("is refused to a role without user.read", async () => {
    await rejectsWith(listStaff(people.teacher.ctx), "FORBIDDEN");
  });
});

describe("inviting staff", () => {
  it("invites a teacher to a Branch and lists the invitation", async () => {
    const invitation = await inviteStaff(people.admin1.ctx, {
      inviteeName: "Cali Macallin",
      phoneNumber: "061 777 0001",
      role: "TEACHER",
      branchIds: [branchId],
    });
    expect(invitation).toMatchObject({ phoneNumber: "+252617770001", role: "TEACHER", branchIds: [branchId] });
    expect((await listInvitations(people.admin1.ctx)).map((i) => i.id)).toContain(invitation.id);
  });

  it("refuses to invite someone who is already a member", async () => {
    const member = await platformDb().user.findUniqueOrThrow({ where: { id: people.teacher.userId } });
    await rejectsWith(
      inviteStaff(people.admin1.ctx, { inviteeName: "Again", phoneNumber: member.phoneNumber!, role: "TEACHER" }),
      "ALREADY_MEMBER",
    );
  });

  it("refuses invitations from a registrar, and revoking another School's invitation", async () => {
    await rejectsWith(
      inviteStaff(people.registrar.ctx, { inviteeName: "X", phoneNumber: phone(), role: "TEACHER" }),
      "FORBIDDEN",
    );
    const foreign = await inviteStaff(people.outsider.ctx, { inviteeName: "Y", phoneNumber: phone(), role: "TEACHER" });
    await rejectsWith(revokeStaffInvitation(people.admin1.ctx, foreign.id), "NOT_PENDING");
    await revokeStaffInvitation(people.outsider.ctx, foreign.id);
  });
});

describe("suspending and reactivating", () => {
  it("suspends a teacher, which locks them out at once, and reactivates them", async () => {
    await setMembershipStatus(people.admin1.ctx, people.teacher.membershipId, "suspend");
    expect(await checkSchoolAccess(people.teacher.userId, schoolId)).toEqual({ ok: false, reason: "MEMBERSHIP_INACTIVE" });
    await setMembershipStatus(people.admin1.ctx, people.teacher.membershipId, "reactivate");
    expect((await checkSchoolAccess(people.teacher.userId, schoolId)).ok).toBe(true);

    const log = await platformDb().platformAuditLog.findMany({
      where: { targetId: people.teacher.membershipId },
      orderBy: { createdAt: "asc" },
    });
    expect(log.map((e) => e.action)).toEqual(["membership.suspended", "membership.reactivated"]);
  });

  it("never lets an administrator suspend themselves, or the last active administrator be suspended", async () => {
    await rejectsWith(setMembershipStatus(people.admin1.ctx, people.admin1.membershipId, "suspend"), "CANNOT_SUSPEND_SELF");

    const admin2 = await addMember("admin2", "SCHOOL_ADMIN");
    await setMembershipStatus(admin2.ctx, people.admin1.membershipId, "suspend");
    // admin2 is now the only active administrator; admin1 is suspended and has no say.
    await rejectsWith(setMembershipStatus(admin2.ctx, admin2.membershipId, "suspend"), "CANNOT_SUSPEND_SELF");
    await setMembershipStatus(admin2.ctx, people.admin1.membershipId, "reactivate");
  });

  it("lets only one of two administrators suspending each other at once succeed", async () => {
    const a = await addMember("racea", "SCHOOL_ADMIN");
    const b = await addMember("raceb", "SCHOOL_ADMIN");
    // Leave exactly these two active.
    for (const tag of ["admin1", "admin2"]) {
      await setMembershipStatus(a.ctx, people[tag].membershipId, "suspend");
    }
    const results = await Promise.allSettled([
      setMembershipStatus(a.ctx, b.membershipId, "suspend"),
      setMembershipStatus(b.ctx, a.membershipId, "suspend"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const active = await platformDb().schoolMembership.count({
      where: { schoolId, role: "SCHOOL_ADMIN", status: "ACTIVE" },
    });
    expect(active).toBe(1);
  });

  it("can't touch another School's members", async () => {
    await rejectsWith(setMembershipStatus(people.outsider.ctx, people.teacher.membershipId, "suspend"), "NOT_FOUND");
  });
});

describe("employee numbers", () => {
  it("sets, refuses a duplicate, and clears", async () => {
    await setEmployeeNumber(people.racea.ctx, people.teacher.membershipId, "EMP-001");
    await rejectsWith(setEmployeeNumber(people.racea.ctx, people.registrar.membershipId, "EMP-001"), "EMPLOYEE_NUMBER_TAKEN");
    let staff = await listStaff(people.racea.ctx);
    expect(staff.find((s) => s.membershipId === people.teacher.membershipId)?.employeeNumber).toBe("EMP-001");

    await setEmployeeNumber(people.racea.ctx, people.teacher.membershipId, "");
    await setEmployeeNumber(people.racea.ctx, people.registrar.membershipId, "EMP-001");
    staff = await listStaff(people.racea.ctx);
    expect(staff.find((s) => s.membershipId === people.teacher.membershipId)?.employeeNumber).toBeNull();
  });

  it("refuses another School's member", async () => {
    await rejectsWith(setEmployeeNumber(people.outsider.ctx, people.teacher.membershipId, "X1"), "NOT_FOUND");
  });
});
