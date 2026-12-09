// The only place the generation runner changes ai_accounts (health after a gateway call). Thin adapter over the
// AI-accounts service (markAccountStatus / coolDownAccounts / incrementImagesToday / syncAiAccounts) so the runner
// keeps a small surface. Framework-free (worker).
import { and, eq } from "drizzle-orm"

import { safeErrorForLog } from "@/server/audit/safe-error"
import { db } from "@/server/db"
import type { AiAccountStatus, AiProvider } from "@/server/db/enums"
import { aiAccounts } from "@/server/db/schema"
import {
  coolDownAccounts,
  incrementImagesToday,
  markAccountStatus,
  syncAiAccounts,
} from "@/server/services/ai-accounts"

/** default cool-down when the gateway reports a usage limit without a retry-after */
export const DEFAULT_LIMIT_COOLDOWN_SEC = 60 * 60
/** short pause of an unreachable gateway (Gemini instance / the ChatGPT gateway) or an exhausted ChatGPT pool */
export const SHORT_COOLDOWN_SEC = 3 * 60
/** at most one account sync triggered by generation errors per this long (the worker also syncs every 10 min) */
export const ERROR_SYNC_THROTTLE_MS = 2 * 60_000

/**
 * Pause accounts for a few minutes (`usage_limited` + limited_until): either some rows or every row of a provider.
 * Longer limits and auth problems already stored are kept (coolDownAccounts).
 */
export async function coolDown(
  target: { ids: readonly string[] } | { provider: AiProvider },
  seconds: number,
  lastError: string | null
): Promise<void> {
  await coolDownAccounts(
    target,
    new Date(Date.now() + Math.max(1, seconds) * 1000),
    lastError
  )
}

const syncState = globalThis as unknown as {
  __genImageErrorSync?: { lastAt: number; running: boolean }
}

/**
 * Refresh ai_accounts from the gateways soon (best effort, at most once per ERROR_SYNC_THROTTLE_MS, never throws,
 * never awaited by the caller). Used when the ChatGPT gateway reports an account problem: the gateway picks the pool
 * account itself, so its own view (GET /api/accounts) is the truth, not the row the app happened to pick.
 */
export function requestAccountSync(now: number = Date.now()): boolean {
  const st = (syncState.__genImageErrorSync ??= { lastAt: 0, running: false })
  if (st.running || now - st.lastAt < ERROR_SYNC_THROTTLE_MS) return false
  st.lastAt = now
  st.running = true
  void syncAiAccounts()
    .catch((e) =>
      console.error(
        `[generate-item] account sync failed: ${safeErrorForLog(e)}`
      )
    )
    .finally(() => {
      st.running = false
    })
  return true
}

export async function markAccount(
  accountId: string,
  status: Extract<AiAccountStatus, "usage_limited" | "auth_failed">,
  opts: { limitedUntil?: Date | null; lastError?: string | null } = {}
): Promise<void> {
  await markAccountStatus(accountId, status, {
    limitedUntil:
      status === "usage_limited"
        ? (opts.limitedUntil ??
          new Date(Date.now() + DEFAULT_LIMIT_COOLDOWN_SEC * 1000))
        : null,
    lastError: opts.lastError ?? null,
  })
}

/** +1 image today; a usage-limited account that just produced an image is active again. */
export async function recordImageSuccess(accountId: string): Promise<void> {
  const count = await incrementImagesToday(accountId)
  if (count === 0) return
  // the account worked, so an expired (or stale) usage limit no longer applies
  await db
    .update(aiAccounts)
    .set({ status: "active", limitedUntil: null })
    .where(
      and(eq(aiAccounts.id, accountId), eq(aiAccounts.status, "usage_limited"))
    )
}
