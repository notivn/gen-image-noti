// Playwright E2E (adapted from Ads-Agent-Simple playwright.config.ts, v0.19.0).
//
// The webServer is scripts/e2e-env.mjs: it re-creates + migrates the DEDICATED database gen_image_e2e (never the dev
// database), starts the pg-boss worker with GATEWAY_FAKE=1 and `next start` of the EXISTING production build (.next,
// run `pnpm build` first) on E2E_PORT (default 3290, so it never collides with `pnpm dev` on 3100).
//
// Projects:
//   setup                  -> auth.setup.ts: /setup creates the first admin -> signed-in storage state
//   smoke-1440 / smoke-390 -> smoke.spec.ts on desktop and phone widths (read-only)
//
//   pnpm test:e2e
//   E2E_REUSE_SERVER=1 pnpm test:e2e    # reuse an env started by hand: node scripts/e2e-env.mjs (same E2E_* vars)
import { randomBytes } from "node:crypto"
import path from "node:path"
import { defineConfig, devices } from "@playwright/test"

const root = import.meta.dirname
const PORT = Number(process.env.E2E_PORT ?? 3290)
const BASE_URL = `http://127.0.0.1:${PORT}`

// Generated once in the main process and inherited by the webServer and the test workers (same process env).
process.env.E2E_SETUP_TOKEN ??= randomBytes(24).toString("base64url")
process.env.E2E_ADMIN_PASSWORD ??= `E2e-${randomBytes(12).toString("base64url")}`

const ADMIN_STATE = path.join(root, "tmp", "e2e", ".auth", "admin.json")

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  outputDir: "test-results",
  use: {
    baseURL: BASE_URL,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    colorScheme: "light",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts$/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "smoke-1440",
      testMatch: /(smoke|flow)\.spec\.ts$/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        storageState: ADMIN_STATE,
      },
    },
    {
      name: "smoke-390",
      testMatch: /(smoke|flow)\.spec\.ts$/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: false,
        hasTouch: true,
        storageState: ADMIN_STATE,
      },
    },
  ],
  webServer: {
    command: "node scripts/e2e-env.mjs",
    cwd: root,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !!process.env.E2E_REUSE_SERVER,
    // database reset + migrate, worker start, then `next start`
    timeout: 240_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      E2E_PORT: String(PORT),
      E2E_SETUP_TOKEN: process.env.E2E_SETUP_TOKEN,
    },
  },
})
