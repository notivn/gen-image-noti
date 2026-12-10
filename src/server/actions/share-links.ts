"use server"
// Share-link actions of signed-in users (Thư viện -> "Tạo link chia sẻ", /library/shares): requireUserForAction ->
// zod (src/lib/schemas/share-links.ts) -> service (src/server/services/share-links.ts, which re-checks who may manage
// the item / the link and writes the activity log in the same transaction). Ids from the client are only lookup keys:
// every permission is decided again on the server.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import {
  createShareLinkSchema,
  shareItemIdSchema,
  shareLinkIdSchema,
  updateShareLinkSchema,
} from "@/lib/schemas/share-links"
import { getRequestMeta } from "@/server/audit/activity-log"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import {
  createShareLink,
  deleteShareLink,
  listItemShareLinks,
  revokeShareLink,
  ShareLinkError,
  updateShareLink,
  type CreatedShareLink,
  type ShareLinkView,
} from "@/server/services/share-links"

function failFrom(e: unknown, context: string): ActionResult<never> {
  if (e instanceof ShareLinkError) return fail(e.message, e.fieldErrors)
  return fail(toUserMessage(e, context))
}

function invalid(error: {
  issues: { message: string; path: PropertyKey[] }[]
}): ActionResult<never> {
  const fieldErrors: Record<string, string> = {}
  for (const i of error.issues) {
    const key = i.path.map(String).join(".") || "_"
    fieldErrors[key] ??= i.message
  }
  return fail(error.issues[0]?.message ?? t.errors.notFound, fieldErrors)
}

function revalidateShares() {
  revalidatePath("/library/shares")
}

export async function createShareLinkAction(
  input: unknown
): Promise<ActionResult<CreatedShareLink>> {
  try {
    const s = await requireUserForAction()
    const parsed = createShareLinkSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const created = await createShareLink(
      s.user,
      parsed.data,
      await getRequestMeta()
    )
    revalidateShares()
    return ok(created, t.toast.created)
  } catch (e) {
    return failFrom(e, "share.create")
  }
}

export async function updateShareLinkAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await requireUserForAction()
    const parsed = updateShareLinkSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    await updateShareLink(s.user, parsed.data, await getRequestMeta())
    revalidateShares()
    return ok(undefined, t.toast.updated)
  } catch (e) {
    return failFrom(e, "share.update")
  }
}

export async function revokeShareLinkAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await requireUserForAction()
    const parsed = shareLinkIdSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    await revokeShareLink(s.user, parsed.data.linkId, await getRequestMeta())
    revalidateShares()
    return ok(undefined, t.toast.revoked)
  } catch (e) {
    return failFrom(e, "share.revoke")
  }
}

export async function deleteShareLinkAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await requireUserForAction()
    const parsed = shareLinkIdSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    await deleteShareLink(s.user, parsed.data.linkId, await getRequestMeta())
    revalidateShares()
    return ok(undefined, t.toast.deleted)
  } catch (e) {
    return failFrom(e, "share.delete")
  }
}

/** Links of one image (share dialog). */
export async function listItemShareLinksAction(
  input: unknown
): Promise<ActionResult<ShareLinkView[]>> {
  try {
    const s = await requireUserForAction()
    const parsed = shareItemIdSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    return ok(await listItemShareLinks(s.user, parsed.data.itemId))
  } catch (e) {
    return failFrom(e, "share.listItem")
  }
}
