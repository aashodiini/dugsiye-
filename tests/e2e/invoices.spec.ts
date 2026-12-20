import { expect, test } from "@playwright/test";
import { seed, signInAndOpenSchool } from "./helpers";

// Each test file signs in from its own simulated device, as separate phones
// would: the sign-in code endpoint allows 3 requests per minute per address.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.12" } });

// In a real browser: an administrator sets the fees; the Branch's Accountant
// adds a uniform to one student, checks the preview, and issues the month. The
// invoice prints in the fee payer's language. The Accountant then takes a
// payment, and only the administrator can allow part payments or reverse one
// (CONTEXT.md: Fee structure, Monthly invoice, Payment, Payment arrangement,
// Reversal; ADR 0008).

const SCHOOL = /E2E Finance/;

test("fees are set, invoiced, paid, and a mistake reversed", async ({ page, browser }) => {
  test.setTimeout(60_000); // two people and a whole billing month: slow on a busy machine
  await signInAndOpenSchool(page, seed.financeAdminPhone, SCHOOL);
  await page.getByRole("link", { name: "Khidmadaha" }).click();
  const newFee = page.getByRole("form", { name: "Ku dar khidmad" });
  for (const [so, en, kind] of [["Waxbarasho", "Tuition", "Bil kasta"], ["Direes", "Uniform", "Hal mar"]]) {
    await newFee.getByLabel("Magaca oo Soomaali ah").fill(so);
    await newFee.getByLabel("Magaca oo Ingiriisi ah").fill(en);
    await newFee.getByLabel("Nooca").selectOption({ label: kind });
    await newFee.getByRole("button", { name: "Ku dar khidmad" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: so })).toBeVisible();
  }

  const prices = page.getByRole("form", { name: "Qiimaha oo doolar ah" });
  const tuition = prices.getByLabel("Waxbarasho, Fasalka 1");
  await tuition.fill("25,5");
  await prices.getByLabel("Direes, Fasalka 1").fill("12");
  await prices.getByRole("button", { name: "Kaydi qiimaha" }).click();
  await expect(prices.getByRole("alert")).toHaveText("Lacagta u qor sida 25 ama 25.50.");
  await tuition.fill("25.50");
  await prices.getByRole("button", { name: "Kaydi qiimaha" }).click();
  await expect(prices.getByRole("status")).toHaveText("Waa la kaydiyay.");

  // The Accountant at Hodan sees the prices but can't change them.
  const accountantContext = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.0.0.13" } });
  const accountant = await accountantContext.newPage();
  await signInAndOpenSchool(accountant, seed.accountantPhone, SCHOOL);
  await accountant.getByRole("link", { name: "Khidmadaha" }).click();
  await expect(accountant.getByText("$25.50")).toBeVisible();
  await expect(accountant.getByRole("button", { name: "Kaydi qiimaha" })).toHaveCount(0);

  // A uniform for Maryan waits for her next invoice.
  await accountant.getByRole("link", { name: "Ardayda" }).click();
  await accountant.getByRole("link", { name: "Maryan Cali Nuur" }).click();
  const account = accountant.getByRole("region", { name: "Khidmadaha iyo biilasha" });
  const charge = account.getByRole("form", { name: "Khidmad hal mar ah" });
  await charge.locator("select").selectOption({ label: "Direes" });
  await charge.getByRole("button", { name: "Ku dar" }).click();
  await expect(account.getByText("Direes · $12.00")).toBeVisible();

  // Two students: 25.50 + 25.50 + 12.00.
  await accountant.getByRole("link", { name: "Biilasha" }).click();
  await expect(accountant.getByText(/2 arday ayaa laga qaadi doonaa \$63\.00/)).toBeVisible();
  accountant.once("dialog", (dialog) => dialog.accept());
  await accountant.getByRole("button", { name: "Bixi 2 biil" }).click();
  await expect(accountant.getByRole("heading", { name: "La bixiyay: 2" })).toBeVisible();
  await expect(accountant.getByText("Arday kasta oo qayb ku jira bishan waa la biileeyay.")).toBeVisible();

  // Maryan's father reads English, so her invoice is in English.
  await accountant.getByRole("row", { name: /Maryan/ }).getByRole("link").click();
  const invoice = accountant.getByRole("article");
  await expect(invoice.getByRole("heading", { name: "Invoice" })).toBeVisible();
  await expect(invoice.getByRole("row", { name: /Uniform/ })).toContainText("$12.00");
  await expect(invoice.getByRole("row", { name: /Total/ })).toContainText("$37.50");
  await expect(accountant.getByRole("button", { name: "Daabac" })).toBeVisible();

  // Paying part of it isn't the Accountant's decision.
  await accountant.getByRole("link", { name: "← Maryan Cali Nuur" }).click();
  await expect(account.getByText("Waxaa lagu leeyahay $37.50")).toBeVisible();
  const studentUrl = accountant.url();
  const payment = account.getByRole("form", { name: "Diiwaangeli lacag-bixinta" });
  const pay = () => payment.getByRole("button", { name: "Diiwaangeli lacag-bixinta" }).click();
  await payment.getByLabel("Lacagta (USD)").fill("20");
  await pay();
  await expect(payment.getByRole("alert")).toContainText("Maamulaha dugsiga waa inuu marka hore oggolaadaa");
  await expect(account.getByRole("form", { name: "Oggolow qayb-bixin" })).toHaveCount(0);

  // The administrator allows it, and the Accountant records $20 by EVC Plus.
  await page.goto(studentUrl);
  const arrange = page.getByRole("form", { name: "Oggolow qayb-bixin" });
  await arrange.getByLabel("Sababta").fill("Shaqo la'aan");
  await arrange.getByRole("button", { name: "Oggolow qayb-bixin" }).click();
  await expect(page.getByText("· Shaqo la'aan")).toBeVisible();
  await payment.getByLabel("Habka bixinta").selectOption("MOBILE_MONEY");
  await payment.getByLabel("Shirkadda").selectOption("EVC_PLUS");
  await payment.getByLabel("Lambarka lacag-dirista").fill("tx-777");
  await pay();

  // Straight to the receipt, in the father's English.
  const receipt = accountant.getByRole("article");
  await expect(receipt.getByRole("heading", { name: "Receipt" })).toBeVisible();
  await expect(receipt.getByText("HODAN-00001").first()).toBeVisible();
  await expect(receipt.getByText("EVC Plus · TX-777")).toBeVisible();
  await expect(receipt.getByRole("row", { name: /Amount received/ })).toContainText("$20.00");
  await expect(accountant.getByRole("form", { name: "Baabi'i lacag-bixintan" })).toHaveCount(0);
  const receiptUrl = accountant.url();

  // $17.50 left for Maryan and $25.50 for Yuusuf; $20 taken today.
  await accountant.getByRole("link", { name: "Yaa lagu leeyahay" }).click();
  await expect(accountant.getByText(/2 arday ayaa lagu leeyahay \$43\.00/)).toBeVisible();
  await accountant.getByRole("link", { name: "Lacagta maalinta" }).click();
  await expect(accountant.getByRole("heading", { name: "Wadarta maalinta: $20.00" })).toBeVisible();

  // Only the administrator can reverse it; the receipt stays, marked.
  await page.goto(receiptUrl);
  const reverse = page.getByRole("form", { name: "Baabi'i lacag-bixintan" });
  await reverse.getByLabel("Sababta").fill("Arday khaldan");
  page.once("dialog", (dialog) => dialog.accept());
  await reverse.getByRole("button", { name: "Baabi'i lacag-bixintan" }).click();
  await expect(page.getByRole("article")).toContainText("This payment was reversed on");
  await expect(page.getByRole("article")).toContainText("Arday khaldan");
  await accountant.goto(studentUrl);
  await expect(account.getByText("Waxaa lagu leeyahay $37.50")).toBeVisible();
  await accountantContext.close();
});
