"use server"
// Studio server action: requireUserForAction -> zod (shared schema) -> createBatch (one transaction: batch + items +
// activity log, then one generate-item job per item). Returns the batch id; the client navigates to /library/<id>.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { studio as t } from "@/lib/i18n/vi/studio"
import { zodFieldErrors } from "@/lib/schemas/auth"
import { createBatchSchema } from "@/lib/schemas/generation"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import {
  createBatch,
  GenerationInputError,
} from "@/server/generation/batch-service"

export async function createBatchAction(
  input: unknown
): Promise<ActionResult<{ batchId: string }>> {
  try {
    const s = await requireUserForAction()
    const parsed = createBatchSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.validation.invalid, zodFieldErrors(parsed.error))
    const res = await createBatch(parsed.data, {
      id: s.user.id,
      email: s.user.email,
      role: s.user.role,
    })
    revalidatePath("/library")
    revalidatePath("/")
    return ok(
      { batchId: res.batchId },
      res.enqueueFailed
        ? t.validation.enqueueFailed
        : t.submitted(parsed.data.count)
    )
  } catch (e) {
    if (e instanceof GenerationInputError)
      return fail(e.message, e.field ? { [e.field]: e.message } : undefined)
    return fail(toUserMessage(e, "generation.createBatch"))
  }
}
