"use server"
// "Chèn logo" action of the batch page: renders a new output version from the master (sharp pipeline). A separate
// module so that the other library pages / actions never load the image pipeline.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { library as t } from "@/lib/i18n/vi/library"
import { applyLogoSchema } from "@/lib/schemas/library"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import { LibraryError } from "@/server/services/library"
import { applyLogo } from "@/server/services/output-versions-render"

/** Apply / change a logo (new output version rendered from the master). */
export async function applyLogoAction(
  input: unknown
): Promise<ActionResult<{ applied: number }>> {
  try {
    const s = await requireUserForAction()
    const parsed = applyLogoSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]?.message ?? t.errors.itemNotFound)
    const res = await applyLogo(s.user, parsed.data)
    revalidatePath("/library")
    revalidatePath("/library/[batchId]", "page")
    return ok({ applied: res.applied }, t.toast.logoApplied(res.applied))
  } catch (e) {
    if (e instanceof LibraryError) return fail(e.message)
    return fail(toUserMessage(e, "library.applyLogo"))
  }
}
