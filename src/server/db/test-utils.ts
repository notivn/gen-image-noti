// Integration-test helpers (Vitest). Database "gen_image_test" on the dev server (same credentials as DATABASE_URL),
// created + migrated on first use and rebuilt automatically when the local migrations diverge from the ones it was
// built with. Ported from Ads-Agent-Simple src/server/db/test-utils.ts (v0.19.0, 9b85898), without log partitions.
//
//   import { getTestDb, truncateAll, isTestDbReady } from "@/server/db/test-utils"
//   describe.skipIf(!isTestDbReady())("...", () => { ... })
//   const db = await getTestDb()          // drizzle instance on gen_image_test (migrated)
//   await truncateAll(db)                 // wipe every public table
//
// - URL: TEST_DATABASE_URL, else DATABASE_URL with the database name replaced by gen_image_test, else the dev default.
//   It NEVER points at a database whose name does not contain _test (guard below).
// - Setup is serialised across Vitest workers with an advisory lock on the "postgres" maintenance DB.
// - No DROP DATABASE: databases are reset with DROP SCHEMA public/drizzle CASCADE + re-migration.
// No app imports besides ./schema + ./enums.
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import pg from "pg"

import { MIGRATION_LOCK_ID } from "./enums"
import * as schema from "./schema"

export const TEST_DB_NAME = "gen_image_test"
const DEV_DEFAULT_URL = `postgres://genimage:genimage_dev@127.0.0.1:${process.env.DEV_DB_PORT || "5434"}/genimage`
/** advisory lock (on the maintenance DB) serialising test-DB bootstrap across Vitest workers */
const TEST_SETUP_LOCK_ID = MIGRATION_LOCK_ID + 1

export type TestDb = NodePgDatabase<typeof schema> & { $client: pg.Pool }

function withDatabase(base: string, name: string): string {
  const u = new URL(base)
  u.pathname = `/${name}`
  return u.toString()
}

function databaseOf(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""))
}

function assertTestDatabaseName(name: string): void {
  if (!/^[a-z0-9_]+$/.test(name) || !/_test($|_)/.test(name)) {
    throw new Error(
      `test-utils: refusing to use database "${name}" for tests (lowercase, must contain _test)`
    )
  }
}

/** Connection URL of the shared integration-test database (gen_image_test). */
export function testDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL
  const url =
    explicit ||
    withDatabase(process.env.DATABASE_URL || DEV_DEFAULT_URL, TEST_DB_NAME)
  assertTestDatabaseName(databaseOf(url))
  return url
}

/** true when the globalSetup prepared the test database (use with describe.skipIf) */
export function isTestDbReady(): boolean {
  return process.env.GEN_IMAGE_TEST_DB === "ready"
}

function migrationsFolder(): string {
  return path.resolve(process.cwd(), process.env.MIGRATIONS_DIR ?? "drizzle")
}

/** sha256 of every local migration, in journal order (same hash drizzle stores in __drizzle_migrations). */
function localMigrationHashes(folder: string): string[] {
  const journalPath = path.join(folder, "meta", "_journal.json")
  if (!existsSync(journalPath))
    throw new Error(`test-utils: no migrations found at ${journalPath}`)
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: { tag: string }[]
  }
  return journal.entries.map((e) =>
    createHash("sha256")
      .update(readFileSync(path.join(folder, `${e.tag}.sql`)).toString())
      .digest("hex")
  )
}

async function appliedMigrationHashes(
  client: pg.ClientBase
): Promise<string[] | null> {
  const exists = await client.query<{ ok: boolean }>(
    "select to_regclass('drizzle.__drizzle_migrations') is not null as ok"
  )
  if (!exists.rows[0]?.ok) return null
  const r = await client.query<{ hash: string }>(
    "select hash from drizzle.__drizzle_migrations order by created_at, id"
  )
  return r.rows.map((row) => row.hash)
}

function isPrefix(prefix: string[], full: string[]): boolean {
  return prefix.length <= full.length && prefix.every((h, i) => h === full[i])
}

async function withClient<T>(
  url: string,
  fn: (c: pg.Client) => Promise<T>
): Promise<T> {
  const c = new pg.Client({
    connectionString: url,
    application_name: "gen-image-test-setup",
    connectionTimeoutMillis: 5_000,
  })
  await c.connect()
  try {
    return await fn(c)
  } finally {
    await c.end().catch(() => {})
  }
}

/** create the database if missing */
async function ensureDatabase(baseUrl: string, name: string): Promise<void> {
  assertTestDatabaseName(name)
  await withClient(withDatabase(baseUrl, "postgres"), async (admin) => {
    const exists = await admin.query(
      "select 1 from pg_database where datname = $1",
      [name]
    )
    if (exists.rowCount) return
    try {
      await admin.query(`CREATE DATABASE "${name}"`)
    } catch (e) {
      // 42P04 duplicate_database (another worker won the race)
      if ((e as { code?: string }).code !== "42P04") throw e
    }
  })
}

/** Empty a test database: drop the app schema + drizzle's journal (pg-boss's schema is kept). */
async function resetSchemas(url: string): Promise<void> {
  assertTestDatabaseName(databaseOf(url))
  await withClient(url, async (c) => {
    await c.query("set lock_timeout = '30s'")
    await c.query("drop schema if exists drizzle cascade")
    await c.query("drop schema if exists public cascade")
    await c.query("create schema public")
  })
}

/** Apply every migration on `url` (single connection, advisory lock MIGRATION_LOCK_ID). */
export async function migrateDatabase(url: string): Promise<void> {
  await withClient(url, async (client) => {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_ID])
    try {
      await migrate(drizzle({ client }), {
        migrationsFolder: migrationsFolder(),
      })
    } finally {
      await client
        .query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_ID])
        .catch(() => {})
    }
  })
}

/** Bring `url` to exactly the local migrations: migrate forward, or reset + migrate when they diverged. */
async function syncMigrations(url: string, local: string[]): Promise<void> {
  const applied = await withClient(url, appliedMigrationHashes)
  if (applied && !isPrefix(applied, local)) await resetSchemas(url)
  await migrateDatabase(url)
}

/** Run `fn` while holding the cross-process test-setup lock (taken on the maintenance DB). */
async function withSetupLock<T>(
  baseUrl: string,
  fn: () => Promise<T>
): Promise<T> {
  return withClient(withDatabase(baseUrl, "postgres"), async (admin) => {
    await admin.query("select pg_advisory_lock($1)", [TEST_SETUP_LOCK_ID])
    try {
      return await fn()
    } finally {
      await admin
        .query("select pg_advisory_unlock($1)", [TEST_SETUP_LOCK_ID])
        .catch(() => {})
    }
  })
}

let setupPromise: Promise<string> | undefined

/**
 * Make sure gen_image_test exists and carries exactly the local migrations (rebuilt when they diverged).
 * Memoised per process; serialised across processes. Resolves with the test DB URL.
 */
export function prepareTestDatabase(): Promise<string> {
  setupPromise ??= (async () => {
    const url = testDatabaseUrl()
    const local = localMigrationHashes(migrationsFolder())
    await withSetupLock(url, async () => {
      await ensureDatabase(url, databaseOf(url))
      await syncMigrations(url, local)
    })
    return url
  })()
  setupPromise.catch(() => {
    setupPromise = undefined
  })
  return setupPromise
}

function openDb(url: string, max: number, appName: string): TestDb {
  const p = new pg.Pool({
    connectionString: url,
    max,
    application_name: appName,
  })
  return drizzle({ client: p, schema, casing: "snake_case" }) as TestDb
}

let testDb: TestDb | undefined

/** Drizzle instance on the migrated gen_image_test database (one small pool per test process). */
export async function getTestDb(): Promise<TestDb> {
  if (testDb) return testDb
  const url = await prepareTestDatabase()
  testDb = openDb(url, 5, "gen-image-test")
  return testDb
}

/** Close the pool opened by getTestDb. */
export async function closeTestDb(): Promise<void> {
  const d = testDb
  testDb = undefined
  if (d) await d.$client.end().catch(() => {})
}

/** true when the test DB server answers */
export async function isTestDbReachable(): Promise<boolean> {
  try {
    await withClient(withDatabase(testDatabaseUrl(), "postgres"), (c) =>
      c.query("select 1")
    )
    return true
  } catch {
    return false
  }
}

/** Empty every table of schema public (one TRUNCATE ... RESTART IDENTITY CASCADE). */
export async function truncateAll(db?: TestDb): Promise<void> {
  const d = db ?? (await getTestDb())
  const client = await d.$client.connect()
  try {
    const r = await client.query<{ name: string }>(
      `select c.relname as name
         from pg_class c
        where c.relnamespace = 'public'::regnamespace
          and c.relkind in ('r', 'p')
          and not c.relispartition
        order by c.relname`
    )
    const tables = r.rows.map((row) => row.name)
    if (tables.length === 0) return
    const quote = (t: string) => `"${t.replace(/"/g, '""')}"`
    await client.query("set lock_timeout = '15s'")
    await client.query(
      `truncate table ${tables.map(quote).join(", ")} restart identity cascade`
    )
  } finally {
    client.release()
  }
}

/** advisory lock id of test files that change the global setting team_can_view (they must not overlap) */
export const TEAM_SETTING_TEST_LOCK = 7373901

/**
 * Hold a Postgres advisory lock on the test database until the returned release() runs (beforeAll / afterAll), so
 * test files that change the same global row (an app setting) run one after the other while the rest stays parallel.
 */
export async function holdTestLock(id: number): Promise<() => Promise<void>> {
  const client = new pg.Client({ connectionString: testDatabaseUrl() })
  await client.connect()
  await client.query("select pg_advisory_lock($1)", [id])
  // closing the session releases the lock
  return async () => {
    await client.end().catch(() => {})
  }
}
