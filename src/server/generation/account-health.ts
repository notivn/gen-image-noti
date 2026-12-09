// The only place the generation runner changes ai_accounts (health after a gateway call). Thin adapter over the
// AI-accounts service (markAccountStatus / incrementImagesToday) so the runner keeps a small surface.
// Framework-free (worker).
import { and, eq } from "drizzle-orm"

import { db } from "@/server/db"
import type { AiAccountStatus } from "@/server/db/enums"
import { aiAccounts } from "@/server/db/schema"
import {
  incrementImagesToday,
  markAccountStatus,
} from "@/server/services/ai-accounts"

/** default cool-down when the gateway reports a usage limit without a retry-after */
export const DEFAULT_LIMIT_COOLDOWN_SEC = 60 * 60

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
