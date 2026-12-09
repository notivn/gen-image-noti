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
import { checkDrain } from "@/server/generation/drain"
import { reapGenerationItems } from "@/server/generation/reaper"
import { registerAllJobs } from "@/server/jobs/registry"
import {
  ensureChatgptHideImageChats,
  syncAiAccounts,
} from "@/server/services/ai-accounts"

const STOP_TIMEOUT_MS = 30_000
/** refresh ai_accounts from the gateways (ChatGPT pool, GEMINI_GATEWAYS instances) this often */
const ACCOUNT_SYNC_INTERVAL_MS = 10 * 60_000
/** how often the worker acknowledges an update drain once nothing is generating (updater waits for it) */
const DRAIN_POLL_MS = 15_000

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

  // best effort: both never throw on a gateway problem; rows must exist before the scheduler picks accounts
  const syncAccounts = async () => {
    try {
      await syncAiAccounts()
    } catch (err) {
      console.error(`[worker] account sync failed: ${errText(err)}`)
    }
  }
  await syncAccounts()
  await ensureChatgptHideImageChats().catch((err) =>
    console.error(`[worker] hide-image-chats push failed: ${errText(err)}`)
  )
  // items abandoned by the previous worker (killed, OOM, stop timed out) or whose job was lost: back in the queue now
  // instead of at the next 5-minute "generation-reaper" run
  try {
    const reaped = await reapGenerationItems(undefined, log)
    log(`generation reaper at start: ${JSON.stringify(reaped)}`)
  } catch (err) {
    console.error(`[worker] generation reaper failed: ${errText(err)}`)
  }
  const syncTimer = setInterval(
    () => void syncAccounts(),
    ACCOUNT_SYNC_INTERVAL_MS
  )
  syncTimer.unref()
  const drainTimer = setInterval(() => {
    checkDrain().catch((err) =>
      console.error(`[worker] drain check failed: ${errText(err)}`)
    )
  }, DRAIN_POLL_MS)
  drainTimer.unref()

  let stopping = false
  const stop = async (reason: string, exitCode = 0) => {
    if (stopping) return
    stopping = true
    log(`${reason}, stopping...`)
    abort.abort()
    clearInterval(syncTimer)
    clearInterval(drainTimer)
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
