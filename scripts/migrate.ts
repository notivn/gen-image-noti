// Run DB migrations at container start (bundled to dist/migrate.mjs) or in dev (`pnpm db:migrate`).
// pg_advisory_lock(MIGRATION_LOCK_ID) prevents concurrent runs; the journal must be strictly increasing BEFORE
// migrating and every local migration applied AFTER (./migrate-check.ts); the pg-boss schema is installed / upgraded
// HERE so a failure surfaces before the swap, not in the new worker. Ported from Ads-Agent-Simple scripts/migrate.ts
// (v0.19.0, 9b85898) without log partitions and seeds.
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Pool } from "pg"
import { PgBoss } from "pg-boss"

import { safeErrorForLog } from "@/server/audit/safe-error"
import { MIGRATION_LOCK_ID } from "@/server/db/enums"
import { PGBOSS_SCHEMA } from "@/server/jobs/boss"

import {
  checkApplied,
  journalProblems,
  localMigrationHashes,
  readJournal,
} from "./migrate-check"

/** Install / upgrade the pg-boss schema with the SAME pg-boss version as the worker of this image, then stop. */
async function migratePgBoss(connectionString: string): Promise<number | null> {
  const boss = new PgBoss({
    connectionString,
    schema: PGBOSS_SCHEMA,
    application_name: "gen-image-migrate-pgboss",
    max: 2,
    migrate: true,
    supervise: false,
    schedule: false,
  })
  boss.on("error", (e) =>
    console.error(`[migrate] pg-boss: ${safeErrorForLog(e)}`)
  )
  try {
    await boss.start()
    return await boss.schemaVersion()
  } finally {
    await boss.stop({ graceful: false, close: true }).catch(() => {})
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error("DATABASE_URL chưa được cấu hình")
  const folder = process.env.MIGRATIONS_DIR ?? "./drizzle"
  const journal = readJournal(folder)
  const bad = journalProblems(journal)
  if (bad.length)
    throw new Error(
      `drizzle/meta/_journal.json không hợp lệ: ${bad.join("; ")}`
    )

  const pool = new Pool({
    connectionString,
    max: 1,
    application_name: "gen-image-migrate",
  })
  const client = await pool.connect()
  client.on("notice", (n) => {
    if (n.severity === "WARNING")
      console.warn(`[migrate] postgres WARNING: ${n.message}`)
  })
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_ID])
    console.log("[migrate] running migrations...")
    await migrate(drizzle({ client }), { migrationsFolder: folder })

    const applied = await client.query<{ hash: string }>(
      "select hash from drizzle.__drizzle_migrations order by created_at, id"
    )
    const check = checkApplied(
      applied.rows.map((r) => r.hash),
      localMigrationHashes(folder, journal)
    )
    if (check.missing.length)
      throw new Error(
        `migration chưa được áp dụng: ${check.missing.join(", ")} (kiểm tra thứ tự "when" trong drizzle/meta/_journal.json)`
      )
    if (check.changed.length)
      console.warn(
        `[migrate] cảnh báo: file migration đã đổi sau khi áp dụng: ${check.changed.join(", ")}`
      )
    if (check.ahead)
      console.log(
        `[migrate] database có ${check.ahead} migration mới hơn bản này (đã quay về bản cũ) - giữ nguyên`
      )
  } finally {
    await client
      .query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_ID])
      .catch(() => {})
    client.release()
    await pool.end()
  }
  console.log("[migrate] pg-boss schema...")
  const bossVersion = await migratePgBoss(connectionString)
  console.log(`[migrate] pg-boss schema v${bossVersion ?? "?"}`)
  console.log("[migrate] done")
}

main().catch((e) => {
  console.error(`[migrate] failed: ${safeErrorForLog(e)}`)
  process.exit(1)
})
