import { expect, test } from "@playwright/test";
import { seed, signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.8" } });

// In a real browser: a School Administrator sets the weekly days off and adds
// closures; a teacher at one Branch sees the calendar read-only, without the
// other Branch's closures (CONTEXT.md: School calendar, Closure).

const SCHOOL = /E2E Sections/;

test("a School Administrator sets days off and closures, and a teacher sees their own", async ({ page, browser }) => {
  await signInAndOpenSchool(page, seed.calendarAdminPhone, SCHOOL);
  await page.getByRole("link", { name: "Kalandarka" }).click();

  // Friday is off until the School chooses; add Thursday.
  const daysOff = page.getByRole("form", { name: "Maalmaha fasaxa ee toddobaadka" });
  const friday = daysOff.locator('input[value="5"]');
  const thursday = daysOff.locator('input[value="4"]');
  await expect(friday).toBeChecked();
  await expect(thursday).not.toBeChecked();
  await thursday.check();
  await daysOff.getByRole("button", { name: "Kaydi" }).click();
  await expect(daysOff.getByRole("status")).toHaveText("Waa la kaydiyay.");
  await page.reload();
  await expect(thursday).toBeChecked();
  await expect(friday).toBeChecked();

  // Dates far ahead, so they stay under "upcoming".
  const form = page.getByRole("form", { name: "Ku dar fasax ama xiritaan" });
  const add = async (so: string, en: string, start: string, end: string, branch?: string) => {
    await form.getByLabel("Magaca oo Soomaali ah").fill(so);
    await form.getByLabel("Magaca oo Ingiriisi ah").fill(en);
    await form.getByLabel("Maalinta ugu horreysa").fill(start);
    await form.getByLabel("Maalinta ugu dambeysa").fill(end);
    if (branch) await form.getByLabel("Waxay khuseysaa").selectOption({ label: branch });
    await form.getByRole("button", { name: "Ku dar" }).click();
  };
  const upcoming = page.getByRole("region", { name: "Hadda iyo kuwa soo socda" });

  await add("Ciidul Fitri", "Eid al-Fitr", "2099-03-10", "2099-03-12");
  await expect(upcoming.getByRole("listitem").filter({ hasText: "Ciidul Fitri" })).toContainText("Dugsiga oo dhan");
  await add("Daad", "Flood", "2099-04-01", "2099-04-01", "Laanta Wadajir");
  await expect(upcoming.getByRole("listitem").filter({ hasText: "Daad" })).toContainText("Laanta Wadajir");

  await add("Khalad", "Mistake", "2099-05-02", "2099-05-01");
  await expect(form.getByRole("alert")).toHaveText(
    "Maalinta ugu dambeysa waa inay la mid tahay ama ka dambaysaa maalinta ugu horreysa.",
  );

  // Enrollment periods: one is open now; an overlapping one is refused.
  const periods = page.getByRole("region", { name: "Xilliyada diiwaangelinta" });
  await expect(periods.getByText("Hadda waa furan yahay")).toBeVisible();
  const period = periods.getByRole("form", { name: "Ku dar xilli" });
  await period.getByLabel("Wuxuu furmayaa").fill("2026-01-01");
  await period.getByLabel("Wuxuu xirmayaa kadib").fill("2098-12-31");
  await period.getByRole("button", { name: "Ku dar xilli" }).click();
  await expect(period.getByRole("alert")).toHaveText("Taariikhahani waxay ku dhacayaan xilli kale oo diiwaangelin.");

  // The Hodan teacher sees the School's holiday, not Wadajir's closure, and no controls.
  const teacherContext = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.9" } });
  const teacher = await teacherContext.newPage();
  await signInAndOpenSchool(teacher, seed.teacherPhone, SCHOOL);
  await teacher.getByRole("link", { name: "Kalandarka" }).click();
  await expect(teacher.getByText("Ciidul Fitri")).toBeVisible();
  await expect(teacher.getByText("Daad", { exact: true })).toHaveCount(0);
  await expect(teacher.getByRole("button", { name: /Ku dar|Kaydi|Tirtir/ })).toHaveCount(0);
  await teacherContext.close();

  page.once("dialog", (dialog) => dialog.accept());
  await upcoming.getByRole("listitem").filter({ hasText: "Daad" }).getByRole("button", { name: "Tirtir" }).click();
  await expect(upcoming.getByRole("listitem").filter({ hasText: "Daad" })).toHaveCount(0);
});
