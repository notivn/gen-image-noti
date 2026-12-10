// AI accounts (architecture.md §4): the app's view of the gateway accounts. ai_accounts rows never hold a token or a
// cookie (AGENTS.md rule 5) - only `gateway_ref` (chatgpt: pool id "acct_" + 24 hex; gemini: cookie account id
// "gacc_" + 24 hex inside the one Gemini gateway) and masked hints. This module:
//   - syncs the ChatGPT pool (GET /api/accounts) and the Gemini accounts (GET /admin/api/gemini-accounts) into rows,
//   - reads rows for /settings/ai-accounts,
//   - offers the worker helpers markAccountStatus / incrementImagesToday / reactivateExpiredLimits.
// FRAMEWORK-FREE (no next/*, no server-only): the worker imports it. Activity logs are written by the server actions.
//
// images_today rolls over at local midnight (APP_TIMEZONE) WITHOUT a date column: every UPDATE of a row resets the
// counter when the row's previous updated_at is on an earlier local day (rolloverImagesToday), and reads show 0 for a
// row not touched today. Invariant: every write to ai_accounts goes through this module.
import {
  and,
  asc,
  eq,
  inArray,
  isNull,
  lt,
  lte,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import { aiAccounts as tAi } from "@/lib/i18n/vi/ai-accounts"
import { db, type DbOrTx } from "@/server/db"
import type { AiAccountStatus, AiProvider } from "@/server/db/enums"
import { aiAccounts } from "@/server/db/schema"
import { env } from "@/server/env"
import {
  getChatgptGatewaySettings,
  getChatgptGatewayStatus,
  listChatgptGatewayAccounts,
  setChatgptHideImageChats,
  type ChatgptGatewayAccount,
} from "@/server/gateways/admin/chatgpt-accounts"
import { isAdminFake } from "@/server/gateways/admin/fake-admin"
import {
  getGeminiGatewayStatus,
  listGeminiAccounts,
  type GeminiGatewayAccount,
} from "@/server/gateways/admin/gemini-admin"
import { isGatewayAdminError } from "@/server/gateways/admin/admin-error"
import {
  geminiGateway,
  isChatgptGatewayConfigured,
} from "@/server/gateways/config"
import { redactSecrets } from "@/server/gateways/gateway-zh"
import { getSetting } from "@/server/settings/app-settings"

/** usage_limited without an explicit end: try the account again after this long. */
export const DEFAULT_LIMIT_MINUTES = 60
const LAST_ERROR_MAX = 300

export interface AiAccountCard {
  id: string
  provider: AiProvider
  label: string
  gatewayRef: string
  emailHint: string | null
  planHint: string | null
  status: AiAccountStatus
  limitedUntil: string | null
  enabled: boolean
  priority: number
  defaultModel: string | null
  autoRenew: boolean
  accessExpiresAt: string | null
  imagesToday: number
  lastCheckedAt: string | null
  lastError: string | null
}

function tz(): string {
  return env().APP_TIMEZONE
}

/** `images_today` as of now: the stored value if the row was updated today (local), else 0. Use it for every read. */
export function imagesTodayRead(): SQL<number> {
  return sql<number>`case when (${aiAccounts.updatedAt} at time zone ${tz()})::date = (now() at time zone ${tz()})::date then ${aiAccounts.imagesToday} else 0 end`
}

/** SET value keeping the counter of today / resetting it on a new local day (see file header). */
function rolloverImagesToday(): SQL<number> {
  return imagesTodayRead()
}

/** Select shape of a card. A function, not a constant: imagesTodayRead() reads env() (APP_TIMEZONE), which must not
 * run at import time (`next build` collects page data without the runtime env). */
const cardColumns = () => ({
  id: aiAccounts.id,
  provider: aiAccounts.provider,
  label: aiAccounts.label,
  gatewayRef: aiAccounts.gatewayRef,
  emailHint: aiAccounts.emailHint,
  planHint: aiAccounts.planHint,
  status: aiAccounts.status,
  limitedUntil: aiAccounts.limitedUntil,
  enabled: aiAccounts.enabled,
  priority: aiAccounts.priority,
  defaultModel: aiAccounts.defaultModel,
  autoRenew: aiAccounts.autoRenew,
  accessExpiresAt: aiAccounts.accessExpiresAt,
  imagesToday: imagesTodayRead(),
  lastCheckedAt: aiAccounts.lastCheckedAt,
  lastError: aiAccounts.lastError,
})

type CardRow = {
  [K in keyof ReturnType<typeof cardColumns>]: unknown
}

function toCard(r: CardRow): AiAccountCard {
  const d = (v: unknown) => (v instanceof Date ? v.toISOString() : null)
  return {
    id: r.id as string,
    provider: r.provider as AiProvider,
    label: r.label as string,
    gatewayRef: r.gatewayRef as string,
    emailHint: (r.emailHint as string | null) ?? null,
    planHint: (r.planHint as string | null) ?? null,
    status: r.status as AiAccountStatus,
    limitedUntil: d(r.limitedUntil),
    enabled: r.enabled as boolean,
    priority: r.priority as number,
    defaultModel: (r.defaultModel as string | null) ?? null,
    autoRenew: r.autoRenew as boolean,
    accessExpiresAt: d(r.accessExpiresAt),
    imagesToday: Number(r.imagesToday) || 0,
    lastCheckedAt: d(r.lastCheckedAt),
    lastError: (r.lastError as string | null) ?? null,
  }
}

/** Every account, ChatGPT first, then by priority (lower first) and label. */
export async function listAiAccounts(
  tx: DbOrTx = db
): Promise<AiAccountCard[]> {
  const rows = await tx
    .select(cardColumns())
    .from(aiAccounts)
    .orderBy(
      asc(aiAccounts.provider),
      asc(aiAccounts.priority),
      asc(aiAccounts.label)
    )
  return rows.map(toCard)
}

export async function getAiAccount(
  id: string,
  tx: DbOrTx = db
): Promise<AiAccountCard | null> {
  const [row] = await tx
    .select(cardColumns())
    .from(aiAccounts)
    .where(eq(aiAccounts.id, id))
    .limit(1)
  return row ? toCard(row) : null
}

function cleanError(text: string | null | undefined): string | null {
  if (!text) return null
  const s = redactSecrets(text, LAST_ERROR_MAX)
  return s || null
}

// ---------------------------------------------------------------------------------------------------------------
// worker helpers (framework-free)
// ---------------------------------------------------------------------------------------------------------------

export interface MarkStatusOptions {
  /** usage_limited: until when (default now + DEFAULT_LIMIT_MINUTES); ignored for other statuses */
  limitedUntil?: Date | null
  /** short Vietnamese reason (redacted, <= 300 chars); `active` clears it unless given */
  lastError?: string | null
}

/**
 * Set the status of an account after a gateway result (worker). `active` clears limitedUntil and lastError.
 * Returns false when the row does not exist.
 */
export async function markAccountStatus(
  id: string,
  status: AiAccountStatus,
  opts: MarkStatusOptions = {},
  tx: DbOrTx = db
): Promise<boolean> {
  const limitedUntil =
    status === "usage_limited"
      ? (opts.limitedUntil ??
        new Date(Date.now() + DEFAULT_LIMIT_MINUTES * 60_000))
      : null
  const lastError =
    opts.lastError !== undefined
      ? cleanError(opts.lastError)
      : status === "active"
        ? null
        : undefined
  const rows = await tx
    .update(aiAccounts)
    .set({
      status,
      limitedUntil,
      ...(lastError !== undefined ? { lastError } : {}),
      lastCheckedAt: new Date(),
      imagesToday: rolloverImagesToday(),
    })
    .where(eq(aiAccounts.id, id))
    .returning({ id: aiAccounts.id })
  return rows.length > 0
}

/** +1 image generated today on this account (resets at local midnight). Returns the new count (0 = no row). */
export async function incrementImagesToday(
  id: string,
  tx: DbOrTx = db
): Promise<number> {
  const [row] = await tx
    .update(aiAccounts)
    .set({ imagesToday: sql`${rolloverImagesToday()} + 1` })
    .where(eq(aiAccounts.id, id))
    .returning({ imagesToday: aiAccounts.imagesToday })
  return row?.imagesToday ?? 0
}

/**
 * Short cool-down (worker): `usage_limited` until `until` for the given accounts (or every account of a provider),
 * so the scheduler leaves them alone for a few minutes (gateway unreachable, ChatGPT pool exhausted). Only touches
 * enabled rows that are `active` or limited for a SHORTER time: a longer limit and auth problems are kept.
 * Returns how many rows changed.
 */
export async function coolDownAccounts(
  target: { ids: readonly string[] } | { provider: AiProvider },
  until: Date,
  lastError: string | null,
  tx: DbOrTx = db
): Promise<number> {
  if ("ids" in target && target.ids.length === 0) return 0
  const rows = await tx
    .update(aiAccounts)
    .set({
      status: "usage_limited",
      limitedUntil: until,
      lastError: cleanError(lastError),
      lastCheckedAt: new Date(),
      imagesToday: rolloverImagesToday(),
    })
    .where(
      and(
        "ids" in target
          ? inArray(aiAccounts.id, [...target.ids])
          : eq(aiAccounts.provider, target.provider),
        eq(aiAccounts.enabled, true),
        or(
          eq(aiAccounts.status, "active"),
          and(
            eq(aiAccounts.status, "usage_limited"),
            or(
              isNull(aiAccounts.limitedUntil),
              lt(aiAccounts.limitedUntil, until)
            )
          )
        )
      )
    )
    .returning({ id: aiAccounts.id })
  return rows.length
}

/** usage_limited accounts whose limitedUntil has passed -> active again. Returns how many. */
export async function reactivateExpiredLimits(
  tx: DbOrTx = db
): Promise<number> {
  const rows = await tx
    .update(aiAccounts)
    .set({
      status: "active",
      limitedUntil: null,
      lastError: null,
      imagesToday: rolloverImagesToday(),
    })
    .where(
      and(
        eq(aiAccounts.status, "usage_limited"),
        lte(aiAccounts.limitedUntil, sql`now()`)
      )
    )
    .returning({ id: aiAccounts.id })
  return rows.length
}

// ---------------------------------------------------------------------------------------------------------------
// admin edits (called by server actions inside their transaction)
// ---------------------------------------------------------------------------------------------------------------

export interface AccountEdit {
  label?: string
  priority?: number
  defaultModel?: string | null
}

export async function updateAccountFields(
  id: string,
  edit: AccountEdit,
  tx: DbOrTx = db
): Promise<boolean> {
  const set: Partial<typeof aiAccounts.$inferInsert> = {}
  if (edit.label !== undefined) set.label = edit.label
  if (edit.priority !== undefined) set.priority = edit.priority
  if (edit.defaultModel !== undefined) set.defaultModel = edit.defaultModel
  const rows = await tx
    .update(aiAccounts)
    .set({ ...set, imagesToday: rolloverImagesToday() })
    .where(eq(aiAccounts.id, id))
    .returning({ id: aiAccounts.id })
  return rows.length > 0
}

export async function setAccountEnabled(
  id: string,
  enabled: boolean,
  tx: DbOrTx = db
): Promise<boolean> {
  const rows = await tx
    .update(aiAccounts)
    .set({ enabled, imagesToday: rolloverImagesToday() })
    .where(eq(aiAccounts.id, id))
    .returning({ id: aiAccounts.id })
  return rows.length > 0
}

export async function deleteAccountRow(
  id: string,
  tx: DbOrTx = db
): Promise<boolean> {
  const rows = await tx
    .delete(aiAccounts)
    .where(eq(aiAccounts.id, id))
    .returning({ id: aiAccounts.id })
  return rows.length > 0
}

// ---------------------------------------------------------------------------------------------------------------
// sync: gateway -> rows
// ---------------------------------------------------------------------------------------------------------------

/** Default label of a ChatGPT row: masked e-mail, else "ChatGPT <last 4 of id>". */
export function chatgptLabel(
  acc: Pick<ChatgptGatewayAccount, "id" | "emailHint">
): string {
  return acc.emailHint || `ChatGPT ${acc.id.slice(-4)}`
}

interface ExistingRow {
  id: string
  gatewayRef: string
  label: string
  status: string
  limitedUntil: Date | null
}

function limitStillRunning(row: ExistingRow | undefined, now: Date): boolean {
  return (
    !!row &&
    row.status === "usage_limited" &&
    !!row.limitedUntil &&
    row.limitedUntil.getTime() > now.getTime()
  )
}

/** Gateway view of one pool account -> app status + limit + reason. */
export function chatgptRowState(
  acc: ChatgptGatewayAccount,
  existing: ExistingRow | undefined,
  now = new Date()
): {
  status: AiAccountStatus
  limitedUntil: Date | null
  lastError: string | null
} {
  switch (acc.status) {
    case "disabled":
      return {
        status: "disabled",
        limitedUntil: null,
        lastError: acc.statusReason,
      }
    case "abnormal":
      return {
        status: "auth_failed",
        limitedUntil: null,
        lastError:
          acc.statusReason ?? acc.lastError ?? tAi.errors.auth_failed.chatgpt,
      }
    case "limited": {
      const reset = acc.imageQuota.resetAt
        ? new Date(acc.imageQuota.resetAt)
        : null
      return {
        status: "usage_limited",
        limitedUntil:
          reset && reset > now
            ? reset
            : (existing?.limitedUntil ??
              new Date(now.getTime() + DEFAULT_LIMIT_MINUTES * 60_000)),
        lastError: acc.statusReason ?? tAi.errors.usage_limit,
      }
    }
    default:
      if (limitStillRunning(existing, now))
        return {
          status: "usage_limited",
          limitedUntil: existing!.limitedUntil,
          lastError: null,
        }
      return { status: "active", limitedUntil: null, lastError: null }
  }
}

export interface PoolSyncResult {
  inserted: number
  updated: number
  deleted: number
}

/**
 * Apply the ChatGPT pool to the rows (pure DB, testable): upsert every pool account by gateway_ref, delete ChatGPT rows
 * whose account left the pool (generation_items keep their history: ai_account_id is ON DELETE SET NULL).
 * Label / priority / enabled / default model are app settings and are kept.
 */
export async function applyChatgptPool(
  accounts: ChatgptGatewayAccount[],
  tx: DbOrTx = db,
  now = new Date()
): Promise<PoolSyncResult> {
  const existing = await tx
    .select({
      id: aiAccounts.id,
      gatewayRef: aiAccounts.gatewayRef,
      label: aiAccounts.label,
      status: aiAccounts.status,
      limitedUntil: aiAccounts.limitedUntil,
    })
    .from(aiAccounts)
    .where(eq(aiAccounts.provider, "chatgpt"))
  const byRef = new Map(existing.map((r) => [r.gatewayRef, r]))
  let inserted = 0
  let updated = 0
  for (const acc of accounts) {
    const row = byRef.get(acc.id)
    const st = chatgptRowState(acc, row, now)
    const common = {
      emailHint: acc.emailHint || null,
      planHint: acc.planType,
      status: st.status,
      limitedUntil: st.limitedUntil,
      autoRenew: acc.autoRenew,
      accessExpiresAt: acc.accessExpiresAt
        ? new Date(acc.accessExpiresAt)
        : null,
      lastCheckedAt: now,
      lastError: cleanError(st.lastError),
    }
    if (row) {
      // an automatic "ChatGPT abcd" label becomes the e-mail hint once the gateway knows it
      const autoLabel = `ChatGPT ${acc.id.slice(-4)}`
      await tx
        .update(aiAccounts)
        .set({
          ...common,
          ...(row.label === autoLabel && acc.emailHint
            ? { label: acc.emailHint }
            : {}),
          imagesToday: rolloverImagesToday(),
        })
        .where(eq(aiAccounts.id, row.id))
      updated++
    } else {
      await tx
        .insert(aiAccounts)
        .values({
          provider: "chatgpt",
          gatewayRef: acc.id,
          label: chatgptLabel(acc),
          ...common,
        })
        .onConflictDoNothing({ target: aiAccounts.gatewayRef })
      inserted++
    }
  }
  const keep = accounts.map((a) => a.id)
  const removed = await tx
    .delete(aiAccounts)
    .where(
      keep.length
        ? and(
            eq(aiAccounts.provider, "chatgpt"),
            notInArray(aiAccounts.gatewayRef, keep)
          )
        : eq(aiAccounts.provider, "chatgpt")
    )
    .returning({ id: aiAccounts.id })
  return { inserted, updated, deleted: removed.length }
}

/** Default label of a Gemini row: the gateway's label (set when the account was added). */
export function geminiLabel(acc: Pick<GeminiGatewayAccount, "id" | "label">) {
  return acc.label || `Gemini ${acc.id.slice(-4)}`
}

/** Gateway view of one Gemini cookie account -> app status + limit + reason (undefined = keep the stored status). */
export function geminiRowState(
  acc: GeminiGatewayAccount,
  existing: ExistingRow | undefined,
  now = new Date()
):
  | {
      status: AiAccountStatus
      limitedUntil: Date | null
      lastError: string | null
    }
  | undefined {
  if (!acc.enabled || acc.status === "disabled")
    return {
      status: "disabled",
      limitedUntil: null,
      lastError: tAi.sync.geminiDisabled,
    }
  if (acc.ready) {
    if (limitStillRunning(existing, now))
      return {
        status: "usage_limited",
        limitedUntil: existing!.limitedUntil,
        lastError: null,
      }
    return { status: "active", limitedUntil: null, lastError: null }
  }
  // still connecting: the next sync decides
  if (acc.status === "starting") return undefined
  return {
    status: "auth_failed",
    limitedUntil: null,
    lastError: acc.lastError ?? tAi.sync.geminiNotReady,
  }
}

/**
 * Apply the Gemini gateway's accounts to the rows (pure DB, testable): upsert every account by gateway_ref (its
 * "gacc_" id), delete Gemini rows whose account left the gateway - including rows of the old one-container-per-account
 * setup (gateway_ref = instance name). generation_items keep their history (ai_account_id ON DELETE SET NULL).
 * Label / priority / enabled / default model are app settings and are kept. `prune: false` only upserts (used right
 * after adding one account when the full list could not be re-read).
 */
export async function applyGeminiAccounts(
  accounts: GeminiGatewayAccount[],
  tx: DbOrTx = db,
  now = new Date(),
  opts: { prune?: boolean } = {}
): Promise<PoolSyncResult> {
  const existing = await tx
    .select({
      id: aiAccounts.id,
      gatewayRef: aiAccounts.gatewayRef,
      label: aiAccounts.label,
      status: aiAccounts.status,
      limitedUntil: aiAccounts.limitedUntil,
    })
    .from(aiAccounts)
    .where(eq(aiAccounts.provider, "gemini"))
  const byRef = new Map(existing.map((r) => [r.gatewayRef, r]))
  let inserted = 0
  let updated = 0
  for (const acc of accounts) {
    const row = byRef.get(acc.id)
    const st = geminiRowState(acc, row, now)
    const stateSet = st
      ? {
          status: st.status,
          limitedUntil: st.limitedUntil,
          lastError: cleanError(st.lastError),
        }
      : {}
    if (row) {
      await tx
        .update(aiAccounts)
        .set({
          ...stateSet,
          emailHint: acc.psidHint || null,
          lastCheckedAt: now,
          imagesToday: rolloverImagesToday(),
        })
        .where(eq(aiAccounts.id, row.id))
      updated++
    } else {
      await tx
        .insert(aiAccounts)
        .values({
          provider: "gemini",
          gatewayRef: acc.id,
          label: geminiLabel(acc),
          emailHint: acc.psidHint || null,
          ...stateSet,
          lastCheckedAt: now,
        })
        .onConflictDoNothing({ target: aiAccounts.gatewayRef })
      inserted++
    }
  }
  if (opts.prune === false) return { inserted, updated, deleted: 0 }
  const keep = accounts.map((a) => a.id)
  const removed = await tx
    .delete(aiAccounts)
    .where(
      keep.length
        ? and(
            eq(aiAccounts.provider, "gemini"),
            notInArray(aiAccounts.gatewayRef, keep)
          )
        : eq(aiAccounts.provider, "gemini")
    )
    .returning({ id: aiAccounts.id })
  return { inserted, updated, deleted: removed.length }
}

/** Live (not stored) data of a Gemini account shown on its card. */
export interface GeminiLiveInfo {
  ready: boolean
  state: GeminiGatewayAccount["status"]
  lastError: string | null
  hasPsidts: boolean
}

/** Live (not stored) data of a pool account shown on its card. */
export interface ChatgptLiveInfo {
  available: boolean
  hasRefreshToken: boolean
  statusReason: string | null
  quota: ChatgptGatewayAccount["imageQuota"]
}

export interface AiGatewaySnapshot {
  fake: boolean
  syncedAt: string
  chatgpt: {
    configured: boolean
    reachable: boolean
    error: string | null
    imageModels: string[]
    /** gateway flag image_remove_conversation_after_result (null = unknown) */
    gatewayHidesImageChats: boolean | null
    live: Record<string, ChatgptLiveInfo>
  }
  gemini: {
    /** gateway address + GEMINI_GATEWAY_API_KEY set */
    configured: boolean
    /** GEMINI_GATEWAY_ADMIN_PASSWORD set (accounts can be listed / added) */
    adminConfigured: boolean
    /** health + account list read */
    reachable: boolean
    error: string | null
    models: string[]
    live: Record<string, GeminiLiveInfo>
  }
}

/**
 * Make the gateway flag "hide image chats" follow the app setting chatgpt_hide_image_chats (default on). Best effort:
 * returns the gateway value after the call, or null when the gateway could not be read. Call at worker start too.
 */
export async function ensureChatgptHideImageChats(): Promise<boolean | null> {
  if (!isChatgptGatewayConfigured() && !isAdminFake()) return null
  try {
    const wanted = await getSetting("chatgpt_hide_image_chats")
    const cur = await getChatgptGatewaySettings()
    if (cur.hideImageChats === wanted) return wanted
    await setChatgptHideImageChats(wanted)
    return wanted
  } catch {
    return null
  }
}

/**
 * Read both gateways and bring the rows up to date. Never throws for a gateway problem (the snapshot says what is
 * down); DB errors propagate. ChatGPT rows are only touched when the pool was read successfully.
 */
export async function syncAiAccounts(
  opts: { timeoutMs?: number } = {}
): Promise<AiGatewaySnapshot> {
  const now = new Date()
  const [chatgptStatus, pool, geminiStatus, geminiList, hide] =
    await Promise.all([
      getChatgptGatewayStatus(opts.timeoutMs),
      (async () => {
        if (!isChatgptGatewayConfigured() && !isAdminFake()) return null
        try {
          return await listChatgptGatewayAccounts(opts.timeoutMs)
        } catch (e) {
          return isGatewayAdminError(e) ? e : null
        }
      })(),
      getGeminiGatewayStatus(opts.timeoutMs),
      (async () => {
        if (!geminiGateway() && !isAdminFake()) return null
        try {
          return await listGeminiAccounts(opts.timeoutMs)
        } catch (e) {
          return isGatewayAdminError(e) ? e : null
        }
      })(),
      ensureChatgptHideImageChats(),
    ])
  const accounts = Array.isArray(pool) ? pool : null
  const geminiAccounts = Array.isArray(geminiList) ? geminiList : null
  await db.transaction(async (tx) => {
    if (accounts) await applyChatgptPool(accounts, tx, now)
    if (geminiAccounts) await applyGeminiAccounts(geminiAccounts, tx, now)
  })
  const geminiLive: Record<string, GeminiLiveInfo> = {}
  for (const acc of geminiAccounts ?? [])
    geminiLive[acc.id] = {
      ready: acc.ready,
      state: acc.status,
      lastError: acc.lastError,
      hasPsidts: acc.hasPsidts,
    }
  const geminiListError =
    geminiList && !Array.isArray(geminiList) ? geminiList.message : null
  const live: Record<string, ChatgptLiveInfo> = {}
  for (const acc of accounts ?? [])
    live[acc.id] = {
      available: acc.available,
      hasRefreshToken: acc.hasRefreshToken,
      statusReason: acc.statusReason,
      quota: acc.imageQuota,
    }
  const poolError = pool && !Array.isArray(pool) ? pool.message : null
  return {
    fake: isAdminFake(),
    syncedAt: now.toISOString(),
    chatgpt: {
      configured: chatgptStatus.configured,
      reachable: chatgptStatus.reachable && !!accounts,
      error: chatgptStatus.error ?? poolError,
      imageModels: chatgptStatus.imageModels,
      gatewayHidesImageChats: hide,
      live,
    },
    gemini: {
      configured: geminiStatus.configured,
      adminConfigured: geminiStatus.adminConfigured,
      reachable: geminiStatus.reachable && !!geminiAccounts,
      error: geminiStatus.error ?? geminiListError,
      models: geminiStatus.models,
      live: geminiLive,
    },
  }
}

/** Accounts the scheduler may consider right now (enabled + active), by provider then priority. */
export async function listUsableAccounts(
  provider?: AiProvider,
  tx: DbOrTx = db
): Promise<AiAccountCard[]> {
  const rows = await tx
    .select(cardColumns())
    .from(aiAccounts)
    .where(
      and(
        eq(aiAccounts.enabled, true),
        eq(aiAccounts.status, "active"),
        provider ? eq(aiAccounts.provider, provider) : undefined
      )
    )
    .orderBy(asc(aiAccounts.priority), asc(aiAccounts.label))
  return rows.map(toCard)
}
