// AI account read model for /settings/ai-accounts (admin). Never returns gateway secrets: the app only stores
// `gateway_ref` and masked hints (AGENTS.md rule 5). Add / reconnect / check go through src/server/gateways/**.
import { asc } from "drizzle-orm"

import { db, type DbOrTx } from "@/server/db"
import { aiAccounts } from "@/server/db/schema"
import type { AiAccountStatus, AiProvider } from "@/server/db/enums"

export interface AiAccountCard {
  id: string
  provider: AiProvider
  label: string
  emailHint: string | null
  planHint: string | null
  status: AiAccountStatus
  limitedUntil: string | null
  enabled: boolean
  priority: number
  imagesToday: number
  lastError: string | null
}

export async function listAiAccounts(
  tx: DbOrTx = db
): Promise<AiAccountCard[]> {
  const rows = await tx
    .select({
      id: aiAccounts.id,
      provider: aiAccounts.provider,
      label: aiAccounts.label,
      emailHint: aiAccounts.emailHint,
      planHint: aiAccounts.planHint,
      status: aiAccounts.status,
      limitedUntil: aiAccounts.limitedUntil,
      enabled: aiAccounts.enabled,
      priority: aiAccounts.priority,
      imagesToday: aiAccounts.imagesToday,
      lastError: aiAccounts.lastError,
    })
    .from(aiAccounts)
    .orderBy(asc(aiAccounts.provider), asc(aiAccounts.priority))
  return rows.map((r) => ({
    ...r,
    provider: r.provider as AiProvider,
    status: r.status as AiAccountStatus,
    limitedUntil: r.limitedUntil?.toISOString() ?? null,
  }))
}
