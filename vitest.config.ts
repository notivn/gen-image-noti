// Adapted from Ads-Agent-Simple vitest.config.ts. Unit + integration tests (Vitest 5).
// DB tests: globalSetup prepares the `gen_image_test` database once and points DATABASE_URL at it; it is skipped
// silently when the dev Postgres is not running (DB tests then skip themselves via isTestDbReady()).
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { parseEnv } from "node:util"
import { defineConfig } from "vitest/config"

// only the connection settings are taken from .env (the test DB name is derived from it, see test-utils.ts)
const envFile = path.resolve(import.meta.dirname, ".env")
const fileEnv: Record<string, string | undefined> = existsSync(envFile)
  ? parseEnv(readFileSync(envFile, "utf8"))
  : {}
for (const key of ["DATABASE_URL", "TEST_DATABASE_URL", "DEV_DB_PORT"]) {
  if (!process.env[key] && fileEnv[key]) process.env[key] = fileEnv[key]
}

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    globalSetup: ["./src/server/db/test-global-setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    restoreMocks: true,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "scripts/**/*.test.ts"],
    exclude: ["node_modules", ".next", "dist", "tests/e2e/**", ".claude/**"],
  },
})
