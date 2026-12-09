// Background worker (pg-boss 12). Dev: `pnpm worker:dev` (tsx watch). Prod: bundled to dist/worker.mjs.
// MUST NOT import "next/*" or "server-only" (directly or transitively) - jobs live in src/server/jobs.
// Jobs are registered from src/server/jobs/registry.ts (list in src/server/jobs/handlers.ts); crons use pg-boss
// schedules with tz = APP_TIMEZONE. SIGTERM/SIGINT: stop taking jobs, let running ones finish (30 s), close the pool.
// Ported from Ads-Agent-Simple scripts/worker.ts (v0.19.0, 9b85898), without the Ads agent/Telegram/Zalo wiring.
import { PgBoss } from "pg-boss"

import { redactString } from "@/server/audit/redact"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { closeDb } from "@/server/db"
import { env, isGatewayFake } from "@/server/env"
import { PGBOSS_SCHEMA, setJobSender } from "@/server/jobs/boss"
import { registerAllJobs } from "@/server/jobs/registry"

const STOP_TIMEOUT_MS = 30_000

function log(msg: string) {
  console.log(`[worker] ${redactString(msg)}`)
}

function errText(e: unknown): string {
  return safeErrorForLog(e)
}

async function main() {
  // validates the runtime env (DATABASE_URL, gateway URLs...); the worker never receives BETTER_AUTH_SECRET
  const e = env()
  process.env.APP_PROCESS_NAME ??= "gen-image-worker"
  process.env.APP_TIMEZONE ??= "Asia/Ho_Chi_Minh"
  if (isGatewayFake()) log("GATEWAY_FAKE=1: gateways are simulated")

  const boss = new PgBoss({
    connectionString: e.DATABASE_URL,
    schema: PGBOSS_SCHEMA,
    application_name: "gen-image-pgboss",
    max: 4,
  })
  boss.on("error", (err) =>
    console.error(`[worker] pg-boss error: ${errText(err)}`)
  )
  await boss.start()
  log("pg-boss started")
  // jobs that enqueue jobs use this started instance
  setJobSender((name, data, options) =>
    options ? boss.send(name, data, options) : boss.send(name, data)
  )

  const abort = new AbortController()
  const names = await registerAllJobs(boss, {
    signal: abort.signal,
    log,
    errText,
  })
  log(`ready: ${names.join(", ")}`)

  let stopping = false
  const stop = async (reason: string, exitCode = 0) => {
    if (stopping) return
    stopping = true
    log(`${reason}, stopping...`)
    abort.abort()
    try {
      await boss.stop({ graceful: true, timeout: STOP_TIMEOUT_MS })
      setJobSender(null)
      await closeDb()
      log("stopped")
      process.exit(exitCode)
    } catch (err) {
      console.error(`[worker] stop failed: ${errText(err)}`)
      process.exit(1)
    }
  }
  process.on("SIGTERM", () => void stop("SIGTERM received"))
  process.on("SIGINT", () => void stop("SIGINT received"))
}

main().catch((e) => {
  console.error(`[worker] failed to start: ${errText(e)}`)
  process.exit(1)
})
