import { expect, test } from "@playwright/test";
import { signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.3" } });

// In a real browser: a School Administrator names class levels in order,
// reorders them, defines subjects, and picks which subjects each level takes
// (CONTEXT.md: Class level, Subject).

test("a School Administrator sets up class levels and subjects", async ({ page }) => {
  await signInAndOpenSchool(page);
  await page.getByRole("link", { name: "Fasallada iyo maaddooyinka" }).click();
  await expect(page.getByText("Weli heer fasal ma jiro.")).toBeVisible();

  const levelForm = page.getByRole("form", { name: "Ku dar heer fasal" });
  for (const [so, en] of [["Fasalka 2", "Grade 2"], ["Fasalka 1", "Grade 1"]]) {
    await levelForm.getByLabel("Magaca oo Soomaali ah").fill(so);
    await levelForm.getByLabel("Magaca oo Ingiriisi ah").fill(en);
    await levelForm.getByRole("button", { name: "Ku dar" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: so })).toBeVisible();
  }

  // Added in the wrong order: move Fasalka 1 up.
  const levels = page.locator("ol > li");
  await expect(levels).toHaveText([/1\.\s*Fasalka 2/, /2\.\s*Fasalka 1/]);
  await levels.filter({ hasText: "Fasalka 1" }).getByRole("button", { name: /Kor u qaad/ }).click();
  await expect(levels).toHaveText([/1\.\s*Fasalka 1/, /2\.\s*Fasalka 2/]);

  // A duplicate name is refused, with the message shown.
  await levelForm.getByLabel("Magaca oo Soomaali ah").fill("Fasalka 1");
  await levelForm.getByLabel("Magaca oo Ingiriisi ah").fill("Another");
  await levelForm.getByRole("button", { name: "Ku dar" }).click();
  await expect(levelForm.getByRole("alert")).toHaveText("Magacaas ama koodhkaas horey ayaa loo isticmaalay.");

  const subjectForm = page.getByRole("form", { name: "Ku dar maaddo" });
  for (const [code, so, en] of [["math", "Xisaab", "Mathematics"], ["CHEM", "Kimisteri", "Chemistry"]]) {
    await subjectForm.getByLabel("Koodhka").fill(code);
    await subjectForm.getByLabel("Magaca oo Soomaali ah").fill(so);
    await subjectForm.getByLabel("Magaca oo Ingiriisi ah").fill(en);
    await subjectForm.getByRole("button", { name: "Ku dar" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: so })).toBeVisible();
  }
  await expect(page.getByText("MATH", { exact: true })).toBeVisible(); // code stored in capitals

  // Fasalka 1 takes Xisaab only; Fasalka 2 takes both.
  const grade1 = page.getByRole("form", { name: "Fasalka 1" });
  await grade1.getByLabel("Xisaab").check();
  await grade1.getByRole("button", { name: "Kaydi" }).click();
  await expect(grade1.getByRole("status")).toHaveText("Waa la kaydiyay.");

  const grade2 = page.getByRole("form", { name: "Fasalka 2" });
  await grade2.getByLabel("Xisaab").check();
  await grade2.getByLabel("Kimisteri").check();
  await grade2.getByRole("button", { name: "Kaydi" }).click();
  await expect(grade2.getByRole("status")).toHaveText("Waa la kaydiyay.");

  // After a reload the choices are still there.
  await page.reload();
  await expect(page.getByRole("form", { name: "Fasalka 1" }).getByLabel("Xisaab")).toBeChecked();
  await expect(page.getByRole("form", { name: "Fasalka 1" }).getByLabel("Kimisteri")).not.toBeChecked();
  await expect(page.getByRole("form", { name: "Fasalka 2" }).getByLabel("Kimisteri")).toBeChecked();

  // A subject still taught can't be deleted.
  // (Scoped to the row: Next.js's route announcer is also an alert.)
  const mathRow = page.getByRole("listitem").filter({ hasText: "Xisaab" });
  await mathRow.getByRole("button", { name: "Tirtir" }).click();
  await expect(mathRow.getByRole("alert")).toHaveText("Tan weli waa la isticmaalayaa, sidaa darteed lama tirtiri karo.");
});
