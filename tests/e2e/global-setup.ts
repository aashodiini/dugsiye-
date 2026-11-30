import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

// Before the browser tests: migrate the test database, start an empty code
// outbox, and seed a School whose ids the tests read from .e2e/seed.json.
export default function globalSetup() {
  mkdirSync(".e2e", { recursive: true });
  writeFileSync(".e2e/codes.jsonl", "");
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL },
  });
  const seed = execSync("npx tsx --conditions=react-server scripts/e2e-seed.mts", { encoding: "utf8" });
  writeFileSync(".e2e/seed.json", seed.trim().split("\n").at(-1)!);
}
