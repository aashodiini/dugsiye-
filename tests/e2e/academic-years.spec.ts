import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// In a real browser with JavaScript: an invited School Administrator signs in
// with a phone code, then sets up academic years and terms. The database's
// date rules come back as messages on the page (CONTEXT.md: Academic year and term).

const seed = JSON.parse(readFileSync(".e2e/seed.json", "utf8")) as { schoolId: string; adminPhone: string };

async function latestCode(phone: string): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const lines = readFileSync(".e2e/codes.jsonl", "utf8").trim().split("\n").filter(Boolean);
    const found = lines.map((l) => JSON.parse(l)).filter((c) => c.destination === phone).at(-1);
    if (found) return found.code;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no code sent to ${phone}`);
}

async function signIn(page: Page, phone: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Lambarka taleefanka").fill(phone.replace("+252", "0"));
  await page.getByRole("button", { name: "Dir koodhka" }).click();
  await page.getByLabel("Koodhka").fill(await latestCode(phone));
  await page.getByRole("button", { name: "Gal" }).click();
  await expect(page.getByRole("link", { name: /E2E Dugsi/ })).toBeVisible();
}

test("a School Administrator sets up academic years and terms", async ({ page }) => {
  await signIn(page, seed.adminPhone);

  await page.getByRole("link", { name: /E2E Dugsi/ }).click();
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
});
