import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

// End-to-end tests: a production build on port 3100 against the TEST database,
// with sign-in codes written to a file the tests read (server/auth/senders.ts).

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;
export const CODE_OUTBOX = ".e2e/codes.jsonl";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node node_modules/next/dist/bin/next build && node node_modules/next/dist/bin/next start --port ${PORT}`,
    url: `${BASE_URL}/sign-in`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      APP_DATABASE_URL: process.env.TEST_APP_DATABASE_URL ?? "",
      PLATFORM_DATABASE_URL: process.env.TEST_PLATFORM_DATABASE_URL ?? "",
      BETTER_AUTH_URL: BASE_URL,
      CODE_SENDER: "file",
      CODE_OUTBOX,
      ALLOW_TEST_CODE_SENDER: "1",
    },
  },
});
