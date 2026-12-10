"use server"
// Admin settings actions: requireUserForAction({role:"admin"}) -> zod -> setSetting (+ activity log, same transaction).
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { settings as tSettings } from "@/lib/i18n/vi/settings"
import { zodFieldErrors } from "@/lib/schemas/auth"
import {
  imageProcessingFormSchema,
  normalizePhoneDevices,
} from "@/lib/schemas/settings"
import { actorOf } from "@/server/audit/activity"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import { withTx } from "@/server/db"
import { probeRaiwGpu } from "@/server/gateways/raiw"
import { PHONE_DEVICE_OPTIONS } from "@/server/image/exif/camera-profiles"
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
    const phoneDevices = normalizePhoneDevices(
      parsed.data.phoneDevices,
      PHONE_DEVICE_OPTIONS.map((o) => o.id)
    )
    if (phoneDevices !== null && phoneDevices.length === 0)
      return fail(tSettings.imageProcessing.invalid, {
        phoneDevices: tSettings.imageProcessing.devices.noneSelected,
      })
    // turning SynthID removal ON needs a GPU on the raiw-gateway; keeping it on (or off) never probes, so a GPU
    // outage does not block saving the other fields (the pipeline falls back to the original image anyway)
    if (parsed.data.synthidRemoval) {
      const before = await getSetting("image_processing")
      if (!before.synthidRemoval) {
        const gpu = await probeRaiwGpu()
        if (gpu.state !== "ready") {
          const t = tSettings.imageProcessing.cleanup.synthidGpu
          return fail(t.blocked, { synthidRemoval: t[gpu.state] })
        }
      }
    }
    await withTx(async (tx) => {
      const current = await getSetting("image_processing", tx)
      // spread over the stored value: keeps the schema's key order (setSetting compares JSON)
      await setSetting(
        tx,
        "image_processing",
        { ...current, ...parsed.data, phoneDevices },
        actorOf(s.user)
      )
    })
    revalidatePath("/settings/image-processing")
    return ok(undefined, tSettings.imageProcessing.saved)
  } catch (e) {
    return fail(toUserMessage(e, "settings.imageProcessing"))
  }
}
