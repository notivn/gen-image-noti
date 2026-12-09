"use server"
// Update actions (admin only): "Kiểm tra ngay" and "Cập nhật ngay" (re-auth). Thin: requireUserForAction -> zod ->
// service (src/server/updates/service.ts). The updater sidecar (scripts/updater.ts) does the actual work.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { updates as t } from "@/lib/i18n/vi/updates"
import { zodFieldErrors } from "@/lib/schemas/auth"
import { startUpdateSchema } from "@/lib/schemas/updates"
import type { UpdateStatus } from "@/lib/update-types"
import { displayVersion } from "@/lib/version"
import { getRequestMeta } from "@/server/audit/activity-log"
import { toUserMessage } from "@/server/auth/errors"
import { ReauthError, requestReauthVerifier } from "@/server/auth/reauth"
import { requireUserForAction } from "@/server/auth/session"
import {
  checkForUpdatesNow,
  getUpdateStatus,
  requestUpdate,
} from "@/server/updates/service"

const UPDATES_PATH = "/settings/updates"

function failFrom(e: unknown, context: string): ActionResult<never> {
  if (e instanceof ReauthError) return fail(e.message, e.fieldErrors)
  return fail(toUserMessage(e, context))
}

/**
 * "Kiểm tra ngay": asks the worker to check GitHub and waits (<= 15 s) for the stored answer. Returns the fresh status
 * snapshot; `error` = the friendly reason when GitHub could not be asked (also stored and shown on the card).
 */
export async function checkForUpdatesAction(): Promise<
  ActionResult<{ status: UpdateStatus; error: string | null }>
> {
  try {
    const s = await requireUserForAction({ role: "admin" })
    const { error } = await checkForUpdatesNow(s.user)
    const status = await getUpdateStatus(s.user)
    revalidatePath("/", "layout")
    const message = error
      ? undefined
      : status.hasUpdate && status.latest
        ? t.toast.checkedNew(displayVersion(status.latest.version))
        : t.toast.checkedLatest
    return ok({ status, error }, message)
  } catch (e) {
    return failFrom(e, "updates.check")
  }
}

/** "Cập nhật ngay": queue an update to the stored latest release after re-auth (password + TOTP when 2FA is on). */
export async function startUpdateAction(
  input: unknown
): Promise<
  ActionResult<{ id: string; fromVersion: string; targetVersion: string }>
> {
  try {
    const s = await requireUserForAction({ role: "admin" })
    const parsed = startUpdateSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]!.message, zodFieldErrors(parsed.error))
    const { targetVersion, password, code } = parsed.data
    const meta = await getRequestMeta()
    const r = await requestUpdate(
      s.user,
      { targetVersion },
      await requestReauthVerifier(s.user, { password, code }),
      { sessionId: s.sessionId, ip: meta.ip, userAgent: meta.userAgent }
    )
    revalidatePath(UPDATES_PATH)
    return ok(r, t.toast.started)
  } catch (e) {
    return failFrom(e, "updates.start")
  }
}
