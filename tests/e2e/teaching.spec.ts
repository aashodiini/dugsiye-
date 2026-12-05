import { expect, test } from "@playwright/test";
import { seed, signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.6" } });

// In a real browser: a School Administrator assigns a teacher to teach a
// subject to a section, and the teacher then sees it under "My classes"
// (CONTEXT.md: Teacher assignment).

const SCHOOL = /E2E Sections/;

test("a School Administrator assigns a teacher, who then sees the class", async ({ page, browser }) => {
  // The teacher signs in on their own phone, which accepts their invitation.
  const teacherContext = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.7" } });
  const teacher = await teacherContext.newPage();
  await signInAndOpenSchool(teacher, seed.teacherPhone, SCHOOL);

  await signInAndOpenSchool(page, seed.sectionsAdminPhone, SCHOOL);
  await page.getByRole("link", { name: "Waxbarista" }).click();
  const grade3A = page.getByRole("region", { name: "Fasalka 3-A" });
  await expect(grade3A).toContainText("Af-Soomaali");

  const mathTeacher = grade3A.getByLabel("Macallinka Xisaab ee Fasalka 3-A");
  await mathTeacher.selectOption({ label: "Macallin E2E" });
  await grade3A.getByRole("row", { name: /Xisaab/ }).getByRole("button", { name: "Kaydi" }).click();
  await expect(grade3A.getByRole("row", { name: /Xisaab/ }).getByRole("status")).toHaveText("Waa la kaydiyay.");
  await page.reload();
  await expect(page.getByRole("region", { name: "Fasalka 3-A" }).getByLabel("Macallinka Xisaab ee Fasalka 3-A"))
    .toHaveValue(/.+/);

  // The teacher sees the class under My classes, with no assignment controls.
  await teacher.getByRole("link", { name: "Waxbarista" }).click();
  await expect(teacher.getByRole("heading", { name: "Fasalladayda" })).toBeVisible();
  const row = teacher.getByRole("listitem").filter({ hasText: "Fasalka 3-A" });
  await expect(row).toContainText("Xisaab");
  await expect(row).toContainText("Laanta Hodan");
  await expect(teacher.getByRole("combobox")).toHaveCount(0);
  await teacherContext.close();
});
