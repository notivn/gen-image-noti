// Picks the AI account (and a concurrency slot on it) for one generation item. architecture.md §5:
// - Gemini: 1 image per instance at a time.
// - ChatGPT: at most 2 images at a time per available account.
// - auto: rotate between both providers by health (fewest images today first, then priority).
// - random: any linked account of either provider, in random order, and ONE image per account at a time (the item
//   holds every slot of the account), so the images of a batch run in parallel on different accounts.
// - skipped: disabled accounts, auth_failed / blocked, usage_limited until `limited_until` has passed.
// Slots are PostgreSQL session advisory locks held on a dedicated connection of a small pool for as long as the
// gateway call runs: a crashed worker drops its connection and therefore its slots - nothing to clean up.
// Framework-free (runs in the worker).
import { and, eq, inArray, lte, or, sql } from "drizzle-orm"
import { Pool, type PoolClient } from "pg"

import { db, type DbOrTx } from "@/server/db"
import type { AiProvider, ProviderPref } from "@/server/db/enums"
import { aiAccounts } from "@/server/db/schema"
import { imagesTodayRead } from "@/server/services/ai-accounts"

/** first int of the two-int advisory lock key (MIGRATION_LOCK_ID 7373801 and the test lock are different) */
export const SLOT_LOCK_NAMESPACE = 7373850

/** images running at the same time on one account */
export const SLOTS_PER_ACCOUNT: Record<AiProvider, number> = {
  gemini: 1,
  chatgpt: 2,
}

export interface SlotAccount {
  id: string
  provider: AiProvider
  label: string
  gatewayRef: string
  defaultModel: string | null
  priority: number
  imagesToday: number
}

export interface Slot {
  account: SlotAccount
  /** slot number on the account (0-based) */
  index: number
  /** free the slot (idempotent) */
  release(): Promise<void>
}

export interface PickSlotOptions {
  /** accounts not to use for this attempt (e.g. the one that just failed) */
  exclude?: readonly string[]
  /** restrict the pick to these accounts (tests; a future "run on this account" action) */
  onlyAccountIds?: readonly string[]
  now?: Date
  /** random source of the `random` order, [0, 1) (tests) */
  random?: () => number
}

const g = globalThis as unknown as { __genImageSlotPool?: Pool | null }

function slotPool(): Pool {
  if (!g.__genImageSlotPool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error("DATABASE_URL chưa được cấu hình")
    const p = new Pool({
      connectionString,
      // 6 concurrent generate-item jobs per worker + headroom
      max: Number(process.env.SLOT_POOL_MAX || 8),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      application_name: "gen-image-slots",
    })
    // a held slot connection killed by the server (restart, idle timeout, admin kill) must not crash the worker:
    // its advisory locks are gone with it, release() then just discards the client
    p.on("connect", (client) => {
      client.on("error", (e) =>
        console.error(`[scheduler] slot connection ended: ${e.message}`)
      )
    })
    p.on("error", (e) =>
      console.error(`[scheduler] slot connection lost: ${e.message}`)
    )
    g.__genImageSlotPool = p
  }
  return g.__genImageSlotPool
}

/** Close the slot pool (tests, worker shutdown). Every held slot is released with it. */
export async function closeSlotPool(): Promise<void> {
  const p = g.__genImageSlotPool
  g.__genImageSlotPool = null
  if (p) await p.end().catch(() => {})
}

/** Providers an item with this preference may use. */
export function providersFor(pref: ProviderPref): AiProvider[] {
  return pref === "auto" || pref === "random" ? ["chatgpt", "gemini"] : [pref]
}

/** `random` takes a whole account (all its slots) for one image; other preferences take one slot. */
export function isExclusive(pref: ProviderPref): boolean {
  return pref === "random"
}

/**
 * Order usable accounts: a fixed provider goes by priority then fewest images today; `auto` spreads load first
 * (fewest images today), then priority, so both providers take turns as they fill up; `random` shuffles them.
 */
export function orderCandidates<
  T extends Pick<SlotAccount, "priority" | "imagesToday" | "provider" | "id">,
>(
  rows: readonly T[],
  pref: ProviderPref,
  random: () => number = Math.random
): T[] {
  if (pref === "random") return shuffle(rows, random)
  return rows.slice().sort((a, b) => {
    const byLoad = a.imagesToday - b.imagesToday
    const byPriority = a.priority - b.priority
    const primary =
      pref === "auto" ? byLoad || byPriority : byPriority || byLoad
    return (
      primary ||
      a.provider.localeCompare(b.provider) ||
      a.id.localeCompare(b.id)
    )
  })
}

/** Fisher-Yates on a copy. */
function shuffle<T>(rows: readonly T[], random: () => number): T[] {
  const out = rows.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Accounts that may take work now for `pref` (not yet checked for a free slot). */
export async function listUsableAccounts(
  pref: ProviderPref,
  now: Date = new Date(),
  tx: DbOrTx = db,
  random?: () => number
): Promise<SlotAccount[]> {
  const rows = await tx
    .select({
      id: aiAccounts.id,
      provider: aiAccounts.provider,
      label: aiAccounts.label,
      gatewayRef: aiAccounts.gatewayRef,
      defaultModel: aiAccounts.defaultModel,
      priority: aiAccounts.priority,
      // lazy daily rollover: a row not touched today counts 0 (ai-accounts.ts header)
      imagesToday: imagesTodayRead(),
    })
    .from(aiAccounts)
    .where(
      and(
        eq(aiAccounts.enabled, true),
        inArray(aiAccounts.provider, providersFor(pref)),
        or(
          eq(aiAccounts.status, "active"),
          and(
            eq(aiAccounts.status, "usage_limited"),
            lte(aiAccounts.limitedUntil, now)
          )
        )
      )
    )
  return orderCandidates(
    rows.map((r) => ({
      ...r,
      provider: r.provider as AiProvider,
      imagesToday: Number(r.imagesToday) || 0,
    })),
    pref,
    random
  )
}

/** Accounts of `pref` that exist at all (any status): distinguishes "busy / limited" from "none configured". */
export async function countAccounts(
  pref: ProviderPref,
  tx: DbOrTx = db
): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(aiAccounts)
    .where(
      and(
        eq(aiAccounts.enabled, true),
        inArray(aiAccounts.provider, providersFor(pref))
      )
    )
  return row?.n ?? 0
}

function slotKey(accountId: string, index: number): string {
  return `${accountId}:${index}`
}

async function tryLock(client: PoolClient, key: string): Promise<boolean> {
  const r = await client.query<{ ok: boolean }>(
    "select pg_try_advisory_lock($1, hashtext($2)) as ok",
    [SLOT_LOCK_NAMESPACE, key]
  )
  return r.rows[0]?.ok === true
}

async function unlock(client: PoolClient, key: string): Promise<void> {
  await client.query("select pg_advisory_unlock($1, hashtext($2))", [
    SLOT_LOCK_NAMESPACE,
    key,
  ])
}

/**
 * Lock the slots this pick needs on `account`: one free slot, or (exclusive) every slot - an account already running
 * an image of any preference is then busy. Returns the held keys and the slot index, or null (nothing stays locked).
 */
async function lockAccount(
  client: PoolClient,
  account: SlotAccount,
  exclusive: boolean
): Promise<{ keys: string[]; index: number } | null> {
  const n = SLOTS_PER_ACCOUNT[account.provider]
  if (!exclusive) {
    for (let index = 0; index < n; index++) {
      const key = slotKey(account.id, index)
      if (await tryLock(client, key)) return { keys: [key], index }
    }
    return null
  }
  const keys: string[] = []
  for (let index = 0; index < n; index++) {
    const key = slotKey(account.id, index)
    if (!(await tryLock(client, key))) {
      for (const k of keys) await unlock(client, k)
      return null
    }
    keys.push(key)
  }
  return { keys, index: 0 }
}

/**
 * Reserve a slot for one image. Returns null when every usable account is busy (or none is usable); the caller then
 * keeps the item queued and tries again later. Always call `release()` once the gateway call has finished.
 */
export async function pickSlot(
  pref: ProviderPref,
  opts: PickSlotOptions = {}
): Promise<Slot | null> {
  const exclude = new Set(opts.exclude ?? [])
  const only = opts.onlyAccountIds ? new Set(opts.onlyAccountIds) : null
  const candidates = (
    await listUsableAccounts(pref, opts.now, db, opts.random)
  ).filter((a) => !exclude.has(a.id) && (!only || only.has(a.id)))
  if (candidates.length === 0) return null

  let client: PoolClient
  try {
    client = await slotPool().connect()
  } catch {
    // slot pool exhausted / DB restarting: behave as "busy"
    return null
  }
  try {
    const exclusive = isExclusive(pref)
    for (const account of candidates) {
      const held = await lockAccount(client, account, exclusive)
      if (!held) continue
      let released = false
      return {
        account,
        index: held.index,
        release: async () => {
          if (released) return
          released = true
          try {
            for (const key of held.keys) await unlock(client, key)
            client.release()
          } catch {
            // dead connection or failed unlock: destroying the connection drops its locks
            try {
              client.release(true)
            } catch {
              /* already released / destroyed */
            }
          }
        },
      }
    }
  } catch (e) {
    client.release(true)
    throw e
  }
  client.release()
  return null
}
