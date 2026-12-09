"use server"
// Studio server action: requireUserForAction -> zod (shared schema) -> createBatch (one transaction: batch + items +
// activity log, then one generate-item job per item). Returns the batch id; the client navigates to /library/<id>.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { studio as t } from "@/lib/i18n/vi/studio"
import { zodFieldErrors } from "@/lib/schemas/auth"
import { createBatchSchema } from "@/lib/schemas/generation"
import { toUserMessage } from "@/server/auth/errors"
import { consumeQuota } from "@/server/auth/quota"
import { requireUserForAction } from "@/server/auth/session"
import {
  createBatch,
  GenerationInputError,
} from "@/server/generation/batch-service"

/** per user: at most this many batches per rolling hour (x 20 images) */
const BATCHES_PER_HOUR = 40

export async function createBatchAction(
  input: unknown
): Promise<ActionResult<{ batchId: string }>> {
  try {
    const s = await requireUserForAction()
    const parsed = createBatchSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.validation.invalid, zodFieldErrors(parsed.error))
    // guard against a runaway client / misuse burning the AI accounts (20 images per batch max)
    const quota = await consumeQuota(
      "create-batch",
      s.user.id,
      BATCHES_PER_HOUR,
      60 * 60_000
    )
    if (!quota.allowed)
      return fail(
        t.validation.tooManyBatches(
          Math.max(1, Math.ceil(quota.retryAfterSec / 60))
        )
      )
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
