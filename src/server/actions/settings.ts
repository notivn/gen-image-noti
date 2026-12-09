"use server"
// Admin settings actions: requireUserForAction({role:"admin"}) -> zod -> setSetting (+ activity log, same transaction).
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { settings as tSettings } from "@/lib/i18n/vi/settings"
import { zodFieldErrors } from "@/lib/schemas/auth"
import { imageProcessingFormSchema } from "@/lib/schemas/settings"
import { actorOf } from "@/server/audit/activity"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import { withTx } from "@/server/db"
import { getSetting, setSetting } from "@/server/settings/app-settings"

export async function saveImageProcessingAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await requireUserForAction({ role: "admin" })
    const parsed = imageProcessingFormSchema.safeParse(input)
    if (!parsed.success)
      return fail(
        tSettings.imageProcessing.invalid,
        zodFieldErrors(parsed.error)
      )
    await withTx(async (tx) => {
      const current = await getSetting("image_processing", tx)
      // spread over the stored value: keeps phoneDevices and the schema's key order (setSetting compares JSON)
      await setSetting(
        tx,
        "image_processing",
        { ...current, ...parsed.data },
        actorOf(s.user)
      )
    })
    revalidatePath("/settings/image-processing")
    return ok(undefined, tSettings.imageProcessing.saved)
  } catch (e) {
    return fail(toUserMessage(e, "settings.imageProcessing"))
  }
}
