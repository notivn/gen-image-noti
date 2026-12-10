"use server"
// Admin actions of /settings/ai-accounts. Pattern: requireUserForAction({role:"admin"}) -> zod -> (re-auth gate for
// adding / deleting accounts and cookies) -> gateway admin call (never inside a DB transaction) -> rows + activity log in ONE
// transaction -> revalidatePath. Secrets typed by the admin (access token, OAuth callback, Gemini cookies) go straight
// to the gateway: they are never stored, logged, put in activity metadata or returned.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { aiAccounts as t, formatVnDate } from "@/lib/i18n/vi/ai-accounts"
import {
  accountTargetSchema,
  addChatgptTokenSchema,
  addGeminiAccountSchema,
  deleteAccountSchema,
  finishChatgptOAuthSchema,
  geminiCookieSchema,
  hideImageChatsSchema,
  setEnabledSchema,
  updateAccountSchema,
} from "@/lib/schemas/ai-accounts"
import { zodFieldErrors } from "@/lib/schemas/auth"
import { actorOf, logRequestActivity } from "@/server/audit/activity-log"
import { toUserMessage, UserFacingError } from "@/server/auth/errors"
import {
  ReauthError,
  requestReauthVerifier,
  requireReauth,
} from "@/server/auth/reauth"
import { requireUserForAction, type AppSession } from "@/server/auth/session"
import { withTx } from "@/server/db"
import { isGatewayAdminError } from "@/server/gateways/admin/admin-error"
import {
  addChatgptAccountByToken,
  deleteChatgptAccount,
  finishChatgptOAuth,
  listChatgptGatewayAccounts,
  refreshChatgptAccount,
  setChatgptAccountEnabled,
  setChatgptHideImageChats,
  startChatgptOAuth,
  type ChatgptOAuthStart,
} from "@/server/gateways/admin/chatgpt-accounts"
import {
  addGeminiAccount,
  deleteGeminiAccount,
  listGeminiAccounts,
  reconnectGeminiAccount,
  setGeminiAccountCookies,
  type GeminiGatewayAccount,
} from "@/server/gateways/admin/gemini-admin"
import {
  applyChatgptPool,
  applyGeminiAccounts,
  deleteAccountRow,
  getAiAccount,
  markAccountStatus,
  setAccountEnabled,
  syncAiAccounts,
  updateAccountFields,
  type AiAccountCard,
} from "@/server/services/ai-accounts"
import { setSetting } from "@/server/settings/app-settings"

const PATH = "/settings/ai-accounts"

function failFrom(e: unknown, context: string): ActionResult<never> {
  if (e instanceof ReauthError) return fail(e.message, e.fieldErrors)
  if (isGatewayAdminError(e)) return fail(e.message)
  return fail(toUserMessage(e, context))
}

async function admin(): Promise<AppSession> {
  return requireUserForAction({ role: "admin" })
}

async function accountOf(
  id: string,
  provider?: AiAccountCard["provider"]
): Promise<AiAccountCard> {
  const acc = await getAiAccount(id)
  if (!acc || (provider && acc.provider !== provider))
    throw new UserFacingError(t.validation.accountInvalid)
  return acc
}

/** Re-read the pool after a change (best effort: the page sync does it too). */
async function resyncChatgptPool(): Promise<void> {
  try {
    const accounts = await listChatgptGatewayAccounts()
    await withTx((tx) => applyChatgptPool(accounts, tx))
  } catch {
    /* the next page load syncs */
  }
}

// ---------------------------------------------------------------------------------------------------------------

export interface GatewayCheckSummary {
  chatgptOk: boolean
  geminiReady: number
  geminiTotal: number
}

/** "Kiểm tra kết nối": read both gateways and update the rows. */
export async function checkGatewaysAction(): Promise<
  ActionResult<GatewayCheckSummary>
> {
  try {
    await admin()
    const snap = await syncAiAccounts({ timeoutMs: 15_000 })
    revalidatePath(PATH)
    const live = Object.values(snap.gemini.live)
    const summary = {
      chatgptOk: snap.chatgpt.reachable,
      geminiReady: live.filter((i) => i.ready).length,
      geminiTotal: live.length,
    }
    return ok(
      summary,
      t.page.checkedSummary(
        summary.chatgptOk,
        summary.geminiReady,
        summary.geminiTotal
      )
    )
  } catch (e) {
    return failFrom(e, "aiAccounts.check")
  }
}

export async function updateAiAccountAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await admin()
    const parsed = updateAccountSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const { id, ...edit } = parsed.data
    const before = await accountOf(id)
    await withTx(async (tx) => {
      await updateAccountFields(id, edit, tx)
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.update",
          target: { type: "ai_account", id, label: edit.label },
          metadata: {
            provider: before.provider,
            before: {
              label: before.label,
              priority: before.priority,
              defaultModel: before.defaultModel,
            },
            after: edit,
          },
        },
        tx
      )
    })
    revalidatePath(PATH)
    return ok(undefined, t.edit.saved)
  } catch (e) {
    return failFrom(e, "aiAccounts.update")
  }
}

export async function setAiAccountEnabledAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await admin()
    const parsed = setEnabledSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const { id, enabled } = parsed.data
    const acc = await accountOf(id)
    // the ChatGPT gateway picks pool accounts itself: the toggle must reach the pool
    if (acc.provider === "chatgpt")
      await setChatgptAccountEnabled(acc.gatewayRef, enabled)
    await withTx(async (tx) => {
      await setAccountEnabled(id, enabled, tx)
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.update",
          target: { type: "ai_account", id, label: acc.label },
          metadata: { provider: acc.provider, enabled },
        },
        tx
      )
    })
    if (acc.provider === "chatgpt") await resyncChatgptPool()
    revalidatePath(PATH)
    return ok(
      undefined,
      enabled ? t.card.enabledOn(acc.label) : t.card.enabledOff(acc.label)
    )
  } catch (e) {
    return failFrom(e, "aiAccounts.enable")
  }
}

/** App setting chatgpt_hide_image_chats (source of truth) + best-effort push to the gateway. */
export async function setHideImageChatsAction(
  input: unknown
): Promise<ActionResult<{ applied: boolean }>> {
  try {
    const s = await admin()
    const parsed = hideImageChatsSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const { enabled } = parsed.data
    await withTx((tx) =>
      setSetting(tx, "chatgpt_hide_image_chats", enabled, actorOf(s.user))
    )
    let applied = true
    try {
      await setChatgptHideImageChats(enabled)
    } catch {
      applied = false
    }
    revalidatePath(PATH)
    return ok(
      { applied },
      applied
        ? t.chatgpt.hideChatsSaved(enabled)
        : t.chatgpt.hideChatsSavedOffline
    )
  } catch (e) {
    return failFrom(e, "aiAccounts.hideChats")
  }
}

// ---- ChatGPT: add / renew / delete -------------------------------------------------------------------------------

export async function startChatgptOAuthAction(): Promise<
  ActionResult<ChatgptOAuthStart>
> {
  try {
    await admin()
    return ok(await startChatgptOAuth())
  } catch (e) {
    return failFrom(e, "aiAccounts.oauthStart")
  }
}

export async function finishChatgptOAuthAction(
  input: unknown
): Promise<ActionResult<{ accountId: string | null }>> {
  try {
    const s = await admin()
    const parsed = finishChatgptOAuthSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const { sessionId, callback, reauth } = parsed.data
    await requireReauth(
      s.user,
      {
        action: "ai_account.create",
        target: { type: "ai_account", label: "chatgpt" },
        metadata: { provider: "chatgpt", method: "oauth" },
      },
      await requestReauthVerifier(s.user, reauth),
      { sessionId: s.sessionId }
    )
    const { account } = await finishChatgptOAuth(sessionId, callback)
    const accounts = await listChatgptGatewayAccounts().catch(() => null)
    await withTx(async (tx) => {
      if (accounts) await applyChatgptPool(accounts, tx)
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.create",
          target: {
            type: "ai_account",
            label: account?.emailHint || "chatgpt",
          },
          metadata: {
            provider: "chatgpt",
            method: "oauth",
            autoRenew: account?.autoRenew ?? true,
            gatewayRef: account?.id ?? null,
          },
        },
        tx
      )
    })
    revalidatePath(PATH)
    return ok({ accountId: account?.id ?? null }, t.add.added)
  } catch (e) {
    return failFrom(e, "aiAccounts.oauthFinish")
  }
}

export async function addChatgptTokenAction(
  input: unknown
): Promise<ActionResult<{ expiresAt: string | null }>> {
  try {
    const s = await admin()
    const parsed = addChatgptTokenSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const { accessToken, reauth } = parsed.data
    await requireReauth(
      s.user,
      {
        action: "ai_account.create",
        target: { type: "ai_account", label: "chatgpt" },
        metadata: { provider: "chatgpt", method: "access_token" },
      },
      await requestReauthVerifier(s.user, reauth),
      { sessionId: s.sessionId }
    )
    const { account, expiresAt } = await addChatgptAccountByToken(accessToken)
    const accounts = await listChatgptGatewayAccounts().catch(() => null)
    await withTx(async (tx) => {
      await applyChatgptPool(accounts ?? [account], tx)
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.create",
          target: { type: "ai_account", label: account.emailHint || "chatgpt" },
          metadata: {
            provider: "chatgpt",
            method: "access_token",
            autoRenew: false,
            expiresAt,
            gatewayRef: account.id,
          },
        },
        tx
      )
    })
    revalidatePath(PATH)
    return ok(
      { expiresAt },
      t.add.addedManual(expiresAt ? formatVnDate(expiresAt) : null)
    )
  } catch (e) {
    return failFrom(e, "aiAccounts.addToken")
  }
}

export async function refreshChatgptAccountAction(
  input: unknown
): Promise<ActionResult<{ expiresAt: string | null; pending: boolean }>> {
  try {
    const s = await admin()
    const parsed = accountTargetSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const acc = await accountOf(parsed.data.id, "chatgpt")
    const r = await refreshChatgptAccount(acc.gatewayRef)
    await resyncChatgptPool()
    await logRequestActivity({
      actor: actorOf(s.user),
      action: "ai_account.reconnect",
      target: { type: "ai_account", id: acc.id, label: acc.label },
      metadata: { provider: "chatgpt", method: "refresh", pending: r.pending },
    })
    revalidatePath(PATH)
    return ok(
      r,
      r.pending
        ? t.chatgpt.renewPending
        : t.chatgpt.renewed(r.expiresAt ? formatVnDate(r.expiresAt) : null)
    )
  } catch (e) {
    return failFrom(e, "aiAccounts.refresh")
  }
}

export async function deleteChatgptAccountAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await admin()
    const parsed = deleteAccountSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const acc = await accountOf(parsed.data.id, "chatgpt")
    await requireReauth(
      s.user,
      {
        action: "ai_account.delete",
        target: { type: "ai_account", id: acc.id, label: acc.label },
        metadata: { provider: "chatgpt", gatewayRef: acc.gatewayRef },
      },
      await requestReauthVerifier(s.user, parsed.data.reauth),
      { sessionId: s.sessionId }
    )
    const r = await deleteChatgptAccount(acc.gatewayRef)
    await withTx(async (tx) => {
      if (!r.pending) await deleteAccountRow(acc.id, tx)
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.delete",
          target: { type: "ai_account", id: acc.id, label: acc.label },
          metadata: {
            provider: "chatgpt",
            gatewayRef: acc.gatewayRef,
            pending: r.pending,
          },
        },
        tx
      )
    })
    revalidatePath(PATH)
    return ok(
      undefined,
      r.pending ? t.chatgpt.deletePending : t.chatgpt.deleted
    )
  } catch (e) {
    return failFrom(e, "aiAccounts.delete")
  }
}

// ---- Gemini: add / cookie / reconnect / delete -----------------------------------------------------------------

/** Add a Google account from pasted cookies (one more Gemini connection). */
export async function addGeminiAccountAction(
  input: unknown
): Promise<ActionResult<{ accountId: string }>> {
  try {
    const s = await admin()
    const parsed = addGeminiAccountSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const { label, psid, psidts, reauth } = parsed.data
    await requireReauth(
      s.user,
      {
        action: "ai_account.create",
        target: { type: "ai_account", label: label || "gemini" },
        metadata: { provider: "gemini", method: "cookie" },
      },
      await requestReauthVerifier(s.user, reauth),
      { sessionId: s.sessionId }
    )
    const account = await addGeminiAccount({
      label: label || undefined,
      psid,
      psidts,
    })
    const list = await listGeminiAccounts().catch(() => null)
    await withTx(async (tx) => {
      // keep the other rows when the list could not be re-read: apply only the new account then
      if (list) await applyGeminiAccounts(list, tx)
      else
        await applyGeminiAccounts([account], tx, new Date(), { prune: false })
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.create",
          target: { type: "ai_account", label: account.label },
          metadata: {
            provider: "gemini",
            method: "cookie",
            gatewayRef: account.id,
            hasPsidts: account.hasPsidts,
          },
        },
        tx
      )
    })
    revalidatePath(PATH)
    return ok({ accountId: account.id }, t.gemini.added(account.label))
  } catch (e) {
    return failFrom(e, "aiAccounts.geminiAdd")
  }
}

export async function setGeminiCookieAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await admin()
    const parsed = geminiCookieSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const { id, psid, psidts, reauth } = parsed.data
    const acc = await accountOf(id, "gemini")
    await requireReauth(
      s.user,
      {
        action: "ai_account.reconnect",
        target: { type: "ai_account", id: acc.id, label: acc.label },
        metadata: { provider: "gemini", method: "cookie" },
      },
      await requestReauthVerifier(s.user, reauth),
      { sessionId: s.sessionId }
    )
    const account = await setGeminiAccountCookies(acc.gatewayRef, {
      psid,
      psidts,
    })
    await withTx(async (tx) => {
      if (account.ready) await markAccountStatus(acc.id, "active", {}, tx)
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.reconnect",
          target: { type: "ai_account", id: acc.id, label: acc.label },
          metadata: {
            provider: "gemini",
            method: "cookie",
            hasPsidts: account.hasPsidts,
          },
        },
        tx
      )
    })
    revalidatePath(PATH)
    return ok(undefined, t.gemini.cookieSaved)
  } catch (e) {
    return failFrom(e, "aiAccounts.geminiCookie")
  }
}

export async function reconnectGeminiAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await admin()
    const parsed = accountTargetSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const acc = await accountOf(parsed.data.id, "gemini")
    let account: GeminiGatewayAccount
    try {
      account = await reconnectGeminiAccount(acc.gatewayRef)
    } catch (e) {
      if (isGatewayAdminError(e) && e.kind === "input")
        await markAccountStatus(acc.id, "auth_failed", { lastError: e.message })
      throw e
    }
    await withTx(async (tx) => {
      if (account.ready) await markAccountStatus(acc.id, "active", {}, tx)
      else
        await markAccountStatus(
          acc.id,
          "auth_failed",
          { lastError: account.lastError ?? t.sync.geminiNotReady },
          tx
        )
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.reconnect",
          target: { type: "ai_account", id: acc.id, label: acc.label },
          metadata: {
            provider: "gemini",
            method: "reconnect",
            ready: account.ready,
          },
        },
        tx
      )
    })
    revalidatePath(PATH)
    if (!account.ready) return fail(account.lastError ?? t.sync.geminiNotReady)
    return ok(undefined, t.gemini.reconnected)
  } catch (e) {
    return failFrom(e, "aiAccounts.geminiReconnect")
  }
}

export async function deleteGeminiAccountAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await admin()
    const parsed = deleteAccountSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const acc = await accountOf(parsed.data.id, "gemini")
    await requireReauth(
      s.user,
      {
        action: "ai_account.delete",
        target: { type: "ai_account", id: acc.id, label: acc.label },
        metadata: { provider: "gemini", gatewayRef: acc.gatewayRef },
      },
      await requestReauthVerifier(s.user, parsed.data.reauth),
      { sessionId: s.sessionId }
    )
    await deleteGeminiAccount(acc.gatewayRef)
    await withTx(async (tx) => {
      await deleteAccountRow(acc.id, tx)
      await logRequestActivity(
        {
          actor: actorOf(s.user),
          action: "ai_account.delete",
          target: { type: "ai_account", id: acc.id, label: acc.label },
          metadata: { provider: "gemini", gatewayRef: acc.gatewayRef },
        },
        tx
      )
    })
    revalidatePath(PATH)
    return ok(undefined, t.gemini.deleted)
  } catch (e) {
    return failFrom(e, "aiAccounts.geminiDelete")
  }
}
