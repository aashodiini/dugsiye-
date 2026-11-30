import { expect, test } from "@playwright/test";
import { signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.1" } });

// In a real browser with JavaScript: an invited School Administrator signs in
// with a phone code, then sets up academic years and terms. The database's
// date rules come back as messages on the page (CONTEXT.md: Academic year and term).

test("a School Administrator sets up academic years and terms", async ({ page }) => {
  await signInAndOpenSchool(page);
  await page.getByRole("link", { name: "Sannadaha waxbarashada" }).click();
  await expect(page.getByText("Weli sannad waxbarasho ma jiro.")).toBeVisible();

  const yearForm = page.locator("form").filter({ hasText: "Sannad waxbarasho cusub" });
  await yearForm.getByLabel("Magaca").fill("2026–2027");
  await yearForm.getByLabel("Taariikhda bilowga").fill("2026-09-01");
  await yearForm.getByLabel("Taariikhda dhammaadka").fill("2027-06-30");
  await yearForm.getByRole("button", { name: "Ku dar" }).click();
  await expect(page.getByRole("heading", { name: "2026–2027" })).toBeVisible();
  await expect(yearForm.getByLabel("Magaca")).toHaveValue(""); // the form cleared itself

  // An overlapping year is refused, with the database's rule shown as a message.
  await yearForm.getByLabel("Magaca").fill("Overlap");
  await yearForm.getByLabel("Taariikhda bilowga").fill("2027-01-01");
  await yearForm.getByLabel("Taariikhda dhammaadka").fill("2027-08-31");
  await yearForm.getByRole("button", { name: "Ku dar" }).click();
  await expect(yearForm.getByRole("alert")).toHaveText("Taariikhahani waxay ku dhacayaan sannad ama xilli kale.");

  // A term inside the year is added; one running past the year's end is refused.
  const termForm = page.locator("form").filter({ hasText: "Ku dar xilli" });
  await termForm.getByLabel("Magaca oo Soomaali ah").fill("Xilliga 1");
  await termForm.getByLabel("Magaca oo Ingiriisi ah").fill("Term 1");
  await termForm.getByLabel("Taariikhda bilowga").fill("2026-09-01");
  await termForm.getByLabel("Taariikhda dhammaadka").fill("2026-12-18");
  await termForm.getByRole("button", { name: "Ku dar" }).click();
  await expect(page.getByText("Xilliga 1")).toBeVisible();

  await termForm.getByLabel("Magaca oo Soomaali ah").fill("Xilliga 3");
  await termForm.getByLabel("Magaca oo Ingiriisi ah").fill("Term 3");
  await termForm.getByLabel("Taariikhda bilowga").fill("2027-05-01");
  await termForm.getByLabel("Taariikhda dhammaadka").fill("2027-07-31");
  await termForm.getByRole("button", { name: "Ku dar" }).click();
  await expect(termForm.getByRole("alert")).toHaveText("Xilli kastaa waa inuu ku jiraa sannadkiisa waxbarasho.");

  // Switching to English switches the whole page.
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Academic years" })).toBeVisible();
  await expect(page.getByText("Term 1")).toBeVisible();

  // The choice is saved on the identity; switch back so later tests start in Somali.
  await page.getByRole("button", { name: "Soomaali" }).click();
  await expect(page.getByRole("heading", { name: "Sannadaha waxbarashada" })).toBeVisible();
});
