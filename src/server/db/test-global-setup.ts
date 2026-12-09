// Vitest globalSetup (vitest.config.ts -> test.globalSetup): prepare gen_image_test ONCE per test run and point every
// worker's DATABASE_URL at it, so modules importing `@/server/db` use the test database.
// Skipped silently when the Postgres server is unreachable outside CI (DB tests then skip themselves).
// Ported from Ads-Agent-Simple src/server/db/test-global-setup.ts (v0.19.0, 9b85898).
import {
  isTestDbReachable,
  prepareTestDatabase,
  testDatabaseUrl,
} from "./test-utils"

export default async function setup(): Promise<void> {
  if (!(await isTestDbReachable())) {
    if (process.env.CI)
      throw new Error(
        `test database server unreachable (${new URL(testDatabaseUrl()).host})`
      )
    process.env.GEN_IMAGE_TEST_DB = "unavailable"
    return
  }
  const url = await prepareTestDatabase()
  process.env.TEST_DATABASE_URL = url
  process.env.DATABASE_URL = url
  process.env.GEN_IMAGE_TEST_DB = "ready"
}
