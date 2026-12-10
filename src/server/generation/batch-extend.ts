// "Tạo thêm ảnh" (batch page): N more images in an existing batch, same inputs (photos, character, background, ratio,
// provider, logo) as the batch, with the batch's template / note / scene or edited ones. The new items are appended
// after the highest idx; edited text is stored on each new item (generation_items.prompt_override) so the images made
// earlier keep describing what they were made with. Lock the batch, check access + the total limit, insert the
// items, bump count, recompute the status (back to queued / running) and log, in ONE transaction; enqueue after
// commit (like createBatch). Framework-free (web action + tests).
import { randomInt } from "node:crypto"
import { and, eq, isNull, sql } from "drizzle-orm"

import { library as tLib } from "@/lib/i18n/vi/library"
import { studio as t } from "@/lib/i18n/vi/studio"
import type { ExtendBatchValues } from "@/lib/schemas/generation"
import { actorOf, logActivity } from "@/server/audit/activity"
import { withTx } from "@/server/db"
import { BATCH_TOTAL_MAX } from "@/server/db/enums"
import {
  generationBatches,
  generationItems,
  promptTemplates,
} from "@/server/db/schema"
import { createRng } from "@/server/image/rng"

import { BatchAccessError } from "./batch-control"
import { GenerationInputError, type BatchActor } from "./batch-service"
import { recomputeBatch } from "./batch-state"
import { enqueueItems, markEnqueueFailed } from "./enqueue"
import { assignFreshVariations } from "./prompt-builder"

export interface ExtendBatchResult {
  batchId: string
  itemIds: string[]
  /** some jobs could not be queued (items marked failed, retry from the batch page) */
  enqueueFailed: boolean
  /** the new items carry an edited template / text */
  promptOverride: boolean
}

export async function extendBatch(
  input: ExtendBatchValues,
  actor: BatchActor,
  opts: { rng?: () => number } = {}
): Promise<ExtendBatchResult> {
  const created = await withTx(async (tx) => {
    const [batch] = await tx
      .select({
        id: generationBatches.id,
        ownerId: generationBatches.ownerId,
        mode: generationBatches.mode,
        templateId: generationBatches.templateId,
        userNote: generationBatches.userNote,
        sceneText: generationBatches.sceneText,
        logoPresetId: generationBatches.logoPresetId,
      })
      .from(generationBatches)
      .where(
        and(
          eq(generationBatches.id, input.batchId),
          isNull(generationBatches.deletedAt)
        )
      )
      // one extend at a time per batch: idx and count stay consistent
      .for("update")
    if (!batch || (actor.role !== "admin" && batch.ownerId !== actor.id))
      throw new BatchAccessError()
    const compose = batch.mode === "compose"

    const [stats] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        maxIdx: sql<number>`coalesce(max(${generationItems.idx}), -1)::int`,
        used: sql<
          (string | null)[]
        >`coalesce(array_agg(${generationItems.variation}), '{}')`,
      })
      .from(generationItems)
      .where(eq(generationItems.batchId, batch.id))
    const total = stats?.total ?? 0
    const room = BATCH_TOTAL_MAX - total
    if (room <= 0)
      throw new GenerationInputError(tLib.extend.full(BATCH_TOTAL_MAX), "count")
    if (input.count > room)
      throw new GenerationInputError(
        tLib.extend.tooMany(room, BATCH_TOTAL_MAX),
        "count"
      )

    // template: the batch's, another one of the same mode, or none (compose only)
    let variations: string[] = []
    if (input.templateId) {
      const [tpl] = await tx
        .select({
          mode: promptTemplates.mode,
          active: promptTemplates.active,
          variations: promptTemplates.variations,
        })
        .from(promptTemplates)
        .where(eq(promptTemplates.id, input.templateId))
      // the batch's own template stays usable after an admin turned it off (same images as before)
      const usable =
        tpl &&
        (tpl.active ||
          actor.role === "admin" ||
          input.templateId === batch.templateId)
      if (!usable)
        throw new GenerationInputError(
          t.validation.templateMissing,
          "templateId"
        )
      if (tpl.mode !== batch.mode)
        throw new GenerationInputError(t.validation.templateMode, "templateId")
      variations = tpl.variations
    } else if (!compose) {
      throw new GenerationInputError(
        t.validation.templateRequired,
        "templateId"
      )
    }
    if (compose && !input.scene)
      throw new GenerationInputError(t.validation.sceneRequired, "scene")

    // only the text of the batch mode counts (the dialog shows one of the two)
    const note = compose ? "" : input.note
    const scene = compose ? input.scene : ""
    const promptOverride =
      input.templateId !== batch.templateId ||
      note !== (batch.userNote ?? "").trim() ||
      scene !== (batch.sceneText ?? "").trim()

    const rng = opts.rng ?? createRng(randomInt(0, 2 ** 31))
    const assigned = assignFreshVariations(
      variations,
      // a new template has its own scenes: nothing of it was used yet
      input.templateId === batch.templateId ? (stats?.used ?? []) : [],
      input.count,
      rng
    )
    const start = (stats?.maxIdx ?? -1) + 1
    const items = await tx
      .insert(generationItems)
      .values(
        assigned.map((variation, i) => ({
          batchId: batch.id,
          idx: start + i,
          variation,
          status: "queued",
          logoPresetId: batch.logoPresetId,
          ...(promptOverride
            ? {
                promptOverride: true,
                templateId: input.templateId,
                userNote: note || null,
                sceneText: scene || null,
              }
            : {}),
        }))
      )
      .returning({ id: generationItems.id, idx: generationItems.idx })
    items.sort((a, b) => a.idx - b.idx)

    await tx
      .update(generationBatches)
      .set({ count: total + items.length })
      .where(eq(generationBatches.id, batch.id))
    await recomputeBatch(tx, batch.id)
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "batch.extend",
      target: { type: "generation_batch", id: batch.id },
      metadata: {
        count: items.length,
        total: total + items.length,
        promptOverride,
        templateId: input.templateId,
      },
    })
    return {
      batchId: batch.id,
      itemIds: items.map((i) => i.id),
      promptOverride,
    }
  })

  const failed = await enqueueItems(created.itemIds)
  if (failed.length > 0) await markEnqueueFailed(created.batchId, failed)
  return { ...created, enqueueFailed: failed.length > 0 }
}
