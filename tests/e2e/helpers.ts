import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

// Shared by the browser tests: the seeded School (tests/e2e/global-setup.ts)
// and signing in through the real sign-in page with a code from the outbox.

export const seed = JSON.parse(readFileSync(".e2e/seed.json", "utf8")) as {
  schoolId: string;
  adminPhone: string;
  sectionsAdminPhone: string;
  calendarAdminPhone: string;
  studentsAdminPhone: string;
  registrarPhone: string;
  financeAdminPhone: string;
  accountantPhone: string;
  teacherPhone: string;
};

async function latestCode(phone: string, after: number): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const lines = readFileSync(".e2e/codes.jsonl", "utf8").trim().split("\n").filter(Boolean);
    const codes = lines.map((l) => JSON.parse(l)).filter((c) => c.destination === phone);
    if (codes.length > after) return codes.at(-1).code;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no code sent to ${phone}`);
}

function codesSentTo(phone: string): number {
  return readFileSync(".e2e/codes.jsonl", "utf8")
    .trim()
    .split("\n")
    .filter((l) => l && JSON.parse(l).destination === phone).length;
}

// Signs in on the Somali sign-in page and opens a seeded School by name.
export async function signInAndOpenSchool(page: Page, phone = seed.adminPhone, school: RegExp = /E2E Dugsi/) {
  const before = codesSentTo(phone);
  await page.goto("/sign-in");
  await page.getByLabel("Lambarka taleefanka").fill(phone.replace("+252", "0"));
  await page.getByRole("button", { name: "Dir koodhka" }).click();
  await page.getByLabel("Koodhka").fill(await latestCode(phone, before));
  await page.getByRole("button", { name: "Gal" }).click();
  await page.getByRole("link", { name: school }).click();
  await expect(page.getByRole("link", { name: "Guudmar" })).toBeVisible();
}
