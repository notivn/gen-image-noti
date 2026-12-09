// pg-boss producer used OUTSIDE the worker: the web app only ever SENDS jobs. It lazily starts a send-only PgBoss
// (no supervision / scheduling / migration - the worker owns those). Inside the worker, scripts/worker.ts installs its
// own started instance with setJobSender() so jobs can enqueue jobs.
// No `next/*`, no `server-only`: shared by web, worker and CLI. Ported from Ads-Agent-Simple (v0.19.0, 9b85898).
import type { PgBoss, SendOptions } from "pg-boss"

import { safeErrorForLog } from "@/server/audit/safe-error"

import type { JobName } from "./names"

/** schema name of pg-boss (scripts/migrate.ts, scripts/worker.ts) */
export const PGBOSS_SCHEMA = "pgboss"

export type JobSender = (
  name: JobName,
  data: object,
  options?: SendOptions
) => Promise<string | null>

interface SenderGlobal {
  __genImageJobSender?: JobSender | null
  __genImageSendBoss?: Promise<{ boss: PgBoss; send: JobSender }> | null
}
const g = globalThis as unknown as SenderGlobal

/** Worker (started PgBoss) or tests (fake). null = back to the lazy send-only PgBoss. */
export function setJobSender(sender: JobSender | null): void {
  g.__genImageJobSender = sender
}

async function lazySendOnlyBoss(): Promise<{ boss: PgBoss; send: JobSender }> {
  g.__genImageSendBoss ??= (async () => {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error("DATABASE_URL chưa được cấu hình")
    const { PgBoss } = await import("pg-boss")
    const boss = new PgBoss({
      connectionString,
      schema: PGBOSS_SCHEMA,
      application_name: "gen-image-pgboss-send",
      max: 2,
      supervise: false,
      schedule: false,
      migrate: false,
    })
    boss.on("error", (e) =>
      console.error(`[jobs] pg-boss error: ${safeErrorForLog(e)}`)
    )
    await boss.start()
    const send: JobSender = (name, data, options) =>
      options ? boss.send(name, data, options) : boss.send(name, data)
    return { boss, send }
  })().catch((e) => {
    // allow a later retry (worker not started / not migrated yet, DB restarting...)
    g.__genImageSendBoss = null
    throw e
  })
  return g.__genImageSendBoss
}

/**
 * Enqueue one job. Returns the pg-boss job id (null when a singleton / dedupe key suppressed it). Throws on failure.
 * Send AFTER the transaction that created the DB row has committed.
 */
export async function sendJob(
  name: JobName,
  data: object = {},
  options?: SendOptions
): Promise<string | null> {
  const injected = g.__genImageJobSender
  if (injected) return injected(name, data, options)
  const { send } = await lazySendOnlyBoss()
  return send(name, data, options)
}

/** Stop the send-only instance (CLI scripts, tests). No-op when it was never started. */
export async function stopSendOnlyBoss(): Promise<void> {
  const pending = g.__genImageSendBoss
  g.__genImageSendBoss = null
  if (!pending) return
  try {
    const { boss } = await pending
    await boss.stop({ graceful: false, timeout: 5_000 })
  } catch {
    /* never started */
  }
}
