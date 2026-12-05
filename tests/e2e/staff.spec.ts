import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.4" } });

// In a real browser: a School Administrator invites a registrar, the registrar
// accepts by signing in, gets an employee number, and is then suspended, which
// shuts them out on their very next request (CONTEXT.md: Invitation, Membership).

test("a School Administrator invites, numbers, and suspends a member of staff", async ({ page, browser }) => {
  const registrarPhone = `+25265${randomInt(1_000_000, 9_999_999)}`;
  await signInAndOpenSchool(page);
  await page.getByRole("link", { name: "Shaqaalaha" }).click();

  // The administrator is listed as "you", without a suspend button.
  const me = page.getByRole("row", { name: /adiga/ });
  await expect(me).toContainText("Maamulaha dugsiga");
  await expect(me.getByRole("button", { name: "Hakii" })).toHaveCount(0);

  // School administrators are always School-wide: the Branch choice disappears.
  const invite = page.getByRole("form", { name: "Casuun shaqaale" });
  await invite.getByLabel("Doorka").selectOption("SCHOOL_ADMIN");
  await expect(invite.getByText("Maamulayaasha dugsigu had iyo jeer")).toBeVisible();
  await invite.getByLabel("Doorka").selectOption("REGISTRAR");

  await invite.getByLabel("Magaca oo dhan").fill("Faarax Diiwaan");
  await invite.getByLabel("Lambarka taleefanka").fill(registrarPhone.replace("+252", "0"));
  await invite.getByRole("button", { name: "Casuun" }).click();
  await expect(invite.getByRole("status")).toContainText(registrarPhone);
  await expect(page.getByRole("region", { name: "Casuumaadaha sugaya" })).toContainText("Faarax Diiwaan");

  // A second invitation to the same number is refused.
  await invite.getByLabel("Magaca oo dhan").fill("Faarax Diiwaan");
  await invite.getByLabel("Lambarka taleefanka").fill(registrarPhone);
  await invite.getByRole("button", { name: "Casuun" }).click();
  await expect(invite.getByRole("alert")).toHaveText("Qofkan casuumaad sugaysa ayuu horey u haystaa.");

  // The registrar accepts by signing in on their own phone.
  const registrarContext = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.5" } });
  const registrar = await registrarContext.newPage();
  await signInAndOpenSchool(registrar, registrarPhone);

  // Now a member: give them an employee number.
  await page.reload();
  const row = page.getByRole("row", { name: /Faarax Diiwaan/ });
  await expect(row).toContainText("Diiwaangeliyaha");
  await row.getByLabel(/Lambarka shaqaalaha/).fill("EMP-7");
  await row.getByRole("button", { name: "Kaydi" }).click();
  await page.reload();
  await expect(page.getByRole("row", { name: /Faarax Diiwaan/ }).getByLabel(/Lambarka shaqaalaha/)).toHaveValue("EMP-7");

  // Suspend them (after the confirmation prompt).
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("row", { name: /Faarax Diiwaan/ }).getByRole("button", { name: "Hakii" }).click();
  await expect(page.getByRole("row", { name: /Faarax Diiwaan/ })).toContainText("La hakiyay");

  // Their very next page load no longer reaches the School.
  await registrar.reload();
  await expect(registrar).toHaveURL(/\/$/);
  await expect(registrar.getByRole("link", { name: /E2E Dugsi/ })).toHaveCount(0);
  await registrarContext.close();
});
