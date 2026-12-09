// Single pg Pool + Drizzle instance (cached on globalThis for Next dev HMR), shared by web, worker and scripts.
// Ported from Ads-Agent-Simple src/server/db/index.ts (v0.19.0, 9b85898) without the advisory-lock pool.
// No `next/*`, no `server-only`: the worker bundle imports this module.
import { sql } from "drizzle-orm"
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import * as schema from "./schema"

export type Schema = typeof schema
export type Database = NodePgDatabase<Schema>
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0]
/** anything that can run queries: the db itself or a transaction */
export type DbOrTx = Database | Tx

const g = globalThis as unknown as {
  __genImagePool?: Pool
  __genImageDb?: Database
}

/** waiting longer than this for a free connection fails instead of hanging */
export const POOL_CONNECT_TIMEOUT_MS = 10_000
const CONNECT_TIMEOUT_MESSAGE = "timeout exceeded when trying to connect"

/** pg-pool's "no connection within connectionTimeoutMillis" error (pool exhausted or database unreachable) */
export function isPoolConnectTimeout(e: unknown): boolean {
  return e instanceof Error && e.message === CONNECT_TIMEOUT_MESSAGE
}

function databaseUrl(): string {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error("DATABASE_URL chưa được cấu hình")
  return connectionString
}

/**
 * A transaction left open without a statement for this long is ended by PostgreSQL: a stuck request / job can no
 * longer hold row locks forever. Transactions here are short by rule - never across a gateway (HTTP) call.
 */
export const IDLE_IN_TRANSACTION_TIMEOUT_MS = 60_000

/** the shared pool (lazy: nothing connects at import time, e.g. during `next build`) */
export function pool(): Pool {
  if (!g.__genImagePool) {
    const max = Number(process.env.DB_POOL_MAX || 10)
    const p = new Pool({
      connectionString: databaseUrl(),
      max: Number.isInteger(max) && max >= 1 ? max : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: POOL_CONNECT_TIMEOUT_MS,
      idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
      application_name: process.env.APP_PROCESS_NAME ?? "gen-image",
    })
    // a connection the server ends (timeout, restart, admin kill) must fail its own queries, not crash the process
    p.on("connect", (client) => {
      client.on("error", (e) =>
        console.error(`[db] connection ended by the server: ${e.message}`)
      )
    })
    p.on("error", (e) =>
      console.error(`[db] idle connection lost: ${e.message}`)
    )
    g.__genImagePool = p
  }
  return g.__genImagePool
}

export function getDb(): Database {
  g.__genImageDb ??= drizzle({ client: pool(), schema, casing: "snake_case" })
  return g.__genImageDb
}

/** Lazy proxy so modules can `import { db }` without connecting at import time. */
export const db: Database = new Proxy({} as Database, {
  get(_t, prop) {
    const real = getDb() as unknown as Record<string | symbol, unknown>
    const v = real[prop]
    return typeof v === "function"
      ? (v as (...a: unknown[]) => unknown).bind(real)
      : v
  },
})

export interface WithTxOptions {
  isolationLevel?: "read committed" | "repeatable read" | "serializable"
  /** `SET LOCAL lock_timeout` for the transaction, e.g. "5s" */
  lockTimeout?: string
  /** `SET LOCAL statement_timeout`, e.g. "30s" */
  statementTimeout?: string
}

const PG_INTERVAL = /^\d+(ms|s|min)?$/

/**
 * Run `fn` in ONE transaction (multi-step changes + their activity_log row).
 * Never keep a transaction open across an HTTP call (gateway, GitHub).
 */
export async function withTx<T>(
  fn: (tx: Tx) => Promise<T>,
  opts: WithTxOptions = {}
): Promise<T> {
  return db.transaction(
    async (tx) => {
      if (opts.lockTimeout) {
        if (!PG_INTERVAL.test(opts.lockTimeout))
          throw new Error("withTx: invalid lockTimeout")
        await tx.execute(
          sql.raw(`set local lock_timeout = '${opts.lockTimeout}'`)
        )
      }
      if (opts.statementTimeout) {
        if (!PG_INTERVAL.test(opts.statementTimeout))
          throw new Error("withTx: invalid statementTimeout")
        await tx.execute(
          sql.raw(`set local statement_timeout = '${opts.statementTimeout}'`)
        )
      }
      return fn(tx)
    },
    opts.isolationLevel ? { isolationLevel: opts.isolationLevel } : undefined
  )
}

/** Close the shared pool (worker SIGTERM, CLI scripts, tests). */
export async function closeDb(): Promise<void> {
  const p = g.__genImagePool
  g.__genImagePool = undefined
  g.__genImageDb = undefined
  if (p) await p.end()
}

export { schema }
export * from "./enums"
