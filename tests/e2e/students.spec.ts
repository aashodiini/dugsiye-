import { randomInt } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { seed, signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.10" } });

// In a real browser: a Registrar at Hodan registers two children of one
// father, deciding the guardian match; an administrator then moves one to
// Wadajir, and the Registrar can no longer see them (CONTEXT.md: Registration,
// Guardian match, Branch transfer).

const SCHOOL = /E2E Sections/;

async function fillStudent(page: Page, givenName: string, phone: string) {
  const form = page.getByRole("form", { name: "Diiwaangeli arday" });
  await form.getByLabel("Magaca ardayga").fill(givenName);
  await form.getByLabel("Magaca aabbaha").fill("Cabdi");
  await form.getByLabel("Magaca awoowga", { exact: true }).fill("Warsame");
  await form.getByLabel("Jinsiga").selectOption({ label: "Gabar" });
  await form.getByLabel("Taariikhda dhalashada").fill("2016-02-03");
  await form.getByLabel("Magaca mas'uulka oo dhan").fill("Cabdi Warsame Nuur");
  await form.getByLabel("Taleefanka mas'uulka").fill(phone);
  return form;
}

test("a Registrar registers siblings, and an administrator transfers one", async ({ page, browser }) => {
  test.setTimeout(60_000); // two people, two registrations: slow on a busy machine
  const phone = `061${randomInt(1_000_000, 9_999_999)}`;
  await signInAndOpenSchool(page, seed.registrarPhone, SCHOOL);
  await page.getByRole("link", { name: "Ardayda" }).click();
  await page.getByRole("link", { name: "Diiwaangeli arday" }).click();

  // Only Hodan is offered to this Registrar, so it is already chosen.
  let form = await fillStudent(page, "Ayaan", "123");
  await expect(form.locator('[name="branchId"]')).toHaveValue(/.+/);
  await form.locator('[name="sectionId"]').selectOption({ label: "Fasalka 3-A (2026–2027)" });

  // A wrong phone number is refused, and nothing typed is lost.
  const submit = () => form.getByRole("button", { name: "Diiwaangeli arday" }).click();
  await submit();
  await expect(form.getByRole("alert")).toHaveText("Geli lambar taleefan oo sax ah oo mas'uulka ah.");
  await expect(form.getByLabel("Magaca ardayga")).toHaveValue("Ayaan");
  await form.getByLabel("Taleefanka mas'uulka").fill(phone);
  await submit();
  await expect(page.getByRole("heading", { name: "Ayaan Cabdi Warsame" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Fasalka uu dhigto" })).toContainText("Fasalka 3-A");
  await expect(page.getByRole("region", { name: "Mas'uuliyiinta" })).toContainText("Lacag bixiye");
  // A Registrar can't move students between Branches.
  await expect(page.getByRole("form", { name: "U wareeji laan kale" })).toHaveCount(0);

  // Her sister: the phone is known, so the Registrar says it's the same father.
  await page.getByRole("link", { name: "← Ardayda" }).click();
  await page.getByRole("link", { name: "Diiwaangeli arday" }).click();
  form = await fillStudent(page, "Hibaaq", phone);
  await submit();
  const review = form.getByRole("region", { name: /Weli lama kaydin/ });
  await review.getByLabel("Cabdi Warsame Nuur, mas'uulka: Ayaan Cabdi Warsame").check();
  await submit();
  await expect(page.getByRole("heading", { name: "Hibaaq Cabdi Warsame" })).toBeVisible();

  // Searching the father's phone finds both sisters.
  await page.getByRole("link", { name: "← Ardayda" }).click();
  await page.getByRole("searchbox", { name: "Raadi" }).fill(phone);
  await page.getByRole("button", { name: "Raadi" }).click();
  await expect(page.getByText("Ardayda la helay: 2")).toBeVisible();
  await page.getByRole("link", { name: "Hibaaq Cabdi Warsame" }).click();
  await expect(page.getByRole("heading", { name: "Hibaaq Cabdi Warsame" })).toBeVisible();
  const studentUrl = page.url();

  // The administrator moves Hibaaq to Wadajir.
  const adminContext = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.11" } });
  const admin = await adminContext.newPage();
  await signInAndOpenSchool(admin, seed.studentsAdminPhone, SCHOOL);
  await admin.goto(studentUrl);
  const transfer = admin.getByRole("form", { name: "U wareeji laan kale" });
  await transfer.getByLabel("Laanta cusub").selectOption({ label: "Laanta Wadajir" });
  admin.once("dialog", (dialog) => dialog.accept());
  await transfer.getByRole("button", { name: "U wareeji laan kale" }).click();
  await expect(admin.getByText(/· Laanta Wadajir · Firfircoon/)).toBeVisible();
  await adminContext.close();

  // Hodan's Registrar no longer reaches her; her sister is still there.
  await page.goto(studentUrl.replace(/\/students\/.*/, `/students?search=${phone}`));
  await expect(page.getByText("Ardayda la helay: 1")).toBeVisible();
  await page.goto(studentUrl);
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hibaaq Cabdi Warsame" })).toHaveCount(0);
});
