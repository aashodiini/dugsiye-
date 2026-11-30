// Seeds the TEST database for one end-to-end run: a School with a Branch and an
// invited School Administrator. Prints the ids as JSON for the Playwright test.
// Run by tests/e2e/global-setup.ts; refuses anything but the test database.

import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";

process.env.APP_DATABASE_URL = process.env.TEST_APP_DATABASE_URL;
process.env.PLATFORM_DATABASE_URL = process.env.TEST_PLATFORM_DATABASE_URL;
if (!process.env.PLATFORM_DATABASE_URL?.includes("/dugsiye_test")) {
  throw new Error("e2e-seed only runs against dugsiye_test");
}

const { disconnectSchoolDb } = await import("@/server/database/school");
const { disconnectPlatformDb, platformDb } = await import("@/server/platform/db");
const { createInvitation } = await import("@/server/platform/invitations");

const run = randomUUID().slice(0, 8);
const db = platformDb();
const creator = await db.user.create({
  data: { id: `e2e-${run}`, name: "E2E", email: `e2e-${run}@example.com` },
});
const school = await db.school.create({
  data: {
    name: `E2E Dugsi ${run}`,
    slug: `e2e-${run}`,
    schoolCode: `E2E-${run}`,
    createdById: creator.id,
    branches: { create: { code: "MAIN", nameSo: "Xarunta", nameEn: "Main" } },
  },
});
const adminPhone = `+25263${randomInt(1_000_000, 9_999_999)}`;
await createInvitation({
  schoolId: school.id,
  contact: { phoneNumber: adminPhone },
  inviteeName: "Maamule E2E",
  role: "SCHOOL_ADMIN",
  invitedById: creator.id,
});

console.log(JSON.stringify({ schoolId: school.id, adminPhone }));
await disconnectSchoolDb();
await disconnectPlatformDb();
