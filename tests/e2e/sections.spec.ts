import { expect, test } from "@playwright/test";
import { seed, signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.2" } });

// In a real browser: sections are lettered A, B, C… per Branch and class
// level, a deleted letter is reused, and a teacher limited to one Branch sees
// only that Branch, without the buttons (CONTEXT.md: Section, Branch scope).

const SCHOOL = /E2E Sections/;

test("a School Administrator adds and removes sections at each Branch", async ({ page }) => {
  await signInAndOpenSchool(page, seed.sectionsAdminPhone, SCHOOL);
  await page.getByRole("link", { name: "Qaybaha fasallada" }).click();

  const hodan = page.getByRole("region", { name: "Laanta Hodan" });
  const wadajir = page.getByRole("region", { name: "Laanta Wadajir" });
  const hodanGrade1 = hodan.getByRole("row", { name: /Fasalka 1/ });

  // Each section chip has a delete button named after it, so count those.
  const chips = hodanGrade1.getByRole("button", { name: /^Tirtir Fasalka 1-/ });
  for (let i = 0; i < 3; i++) {
    await hodanGrade1.getByRole("button", { name: "+ Ku dar qayb" }).click();
    await expect(chips).toHaveCount(i + 1);
  }
  await expect(hodanGrade1).toContainText("Fasalka 1-A");
  await expect(hodanGrade1).toContainText("Fasalka 1-C");

  // Wadajir letters its own sections from A.
  await wadajir.getByRole("row", { name: /Fasalka 2/ }).getByRole("button", { name: "+ Ku dar qayb" }).click();
  await expect(wadajir).toContainText("Fasalka 2-A");

  // Deleting B and adding again reuses B.
  await hodanGrade1.getByRole("button", { name: "Tirtir Fasalka 1-B" }).click();
  await expect(hodanGrade1.getByRole("button", { name: "Tirtir Fasalka 1-B" })).toHaveCount(0);
  await hodanGrade1.getByRole("button", { name: "+ Ku dar qayb" }).click();
  await expect(hodanGrade1.getByRole("button", { name: "Tirtir Fasalka 1-B" })).toBeVisible();
});

test("a teacher limited to Hodan sees only Hodan's sections, read-only", async ({ page }) => {
  await signInAndOpenSchool(page, seed.teacherPhone, SCHOOL);
  await page.getByRole("link", { name: "Qaybaha fasallada" }).click();

  await expect(page.getByRole("region", { name: "Laanta Hodan" })).toContainText("Fasalka 1-A");
  await expect(page.getByRole("region", { name: "Laanta Wadajir" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Ku dar qayb|Tirtir/ })).toHaveCount(0);
});
