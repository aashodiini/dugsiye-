import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectSchoolDb } from "@/server/database/school";
import { disconnectPlatformDb, platformDb } from "@/server/platform/db";
import { changeSchoolStatus } from "@/server/platform/schools";
import { authorizeSchool } from "@/server/tenant/school-context";

// Spec §3.3: membership, status, and role permission are checked on every
// request, deny by default.

const run = randomUUID().slice(0, 8);
let schoolId: string;
let teacherId: string;
let strangerId: string;
let branchId: string;

beforeAll(async () => {
  const db = platformDb();
  const [creator, teacher, stranger] = await Promise.all(
    ["creator", "teacher", "stranger"].map((tag) =>
      db.user.create({ data: { id: `${tag}-${run}`, name: tag, email: `${tag}-${run}@example.com` } }),
    ),
  );
  teacherId = teacher.id;
  strangerId = stranger.id;
  const school = await db.school.create({
    data: {
      name: `Context ${run}`,
      slug: `context-${run}`,
      schoolCode: `CTX-${run}`,
      createdById: creator.id,
      branches: { create: { code: "MAIN", nameSo: "Xarunta", nameEn: "Main" } },
    },
    include: { branches: true },
  });
  schoolId = school.id;
  branchId = school.branches[0].id;
  await db.schoolMembership.create({
    data: {
      schoolId,
      userId: teacherId,
      role: "TEACHER",
      status: "ACTIVE",
      branches: { create: { branchId } },
    },
  });
});

afterAll(async () => {
  await disconnectSchoolDb();
  await disconnectPlatformDb();
});

describe("authorizeSchool", () => {
  it("lets a teacher in, scoped to their Branch, with the teacher's permissions", async () => {
    const result = await authorizeSchool(teacherId, schoolId, "attendance.record");
    if (!result.ok) throw new Error(result.reason);
    expect(result.context).toMatchObject({ role: "TEACHER", branchIds: [branchId] });
    expect(result.context.can("academic.manage")).toBe(false);
  });

  it("refuses a permission the role doesn't have", async () => {
    expect(await authorizeSchool(teacherId, schoolId, "academic.manage")).toEqual({ ok: false, reason: "FORBIDDEN" });
  });

  it("refuses someone with no membership", async () => {
    expect(await authorizeSchool(strangerId, schoolId)).toEqual({ ok: false, reason: "NOT_A_MEMBER" });
  });

  it("refuses everyone while the School is suspended", async () => {
    await changeSchoolStatus({ schoolId, transition: "suspend", reason: "Test", actorUserId: strangerId });
    expect(await authorizeSchool(teacherId, schoolId)).toEqual({ ok: false, reason: "UNAVAILABLE" });
    await changeSchoolStatus({ schoolId, transition: "reactivate", actorUserId: strangerId });
    expect((await authorizeSchool(teacherId, schoolId)).ok).toBe(true);
  });
});
