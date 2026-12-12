// Batch page, more images IN the same batch (same photos, character, background, provider, logo):
// - "Tạo tiếp" (extendBatch): N more images with the batch's template / note / scene / ratio or edited ones. The new
//   items are appended after the highest idx; an edited prompt is stored on each new item (generation_items
//   .prompt_override) and another ratio in generation_items.aspect, so the images made earlier keep describing what
//   they were made with. Lock the batch, check access + the total limit, insert the items, bump count, recompute the
//   status (back to queued / running) and log, in ONE transaction; enqueue after commit (like createBatch).
// - "Sửa và tạo lại" (editRetryItem): ONE failed image goes back to the queue in its place (same number), with an
//   edited template / text / ratio. Same checks, same transaction pattern as retryItems (batch-control.ts).
// Framework-free (web actions + tests).
import { randomInt } from "node:crypto"
import { and, eq, isNull, sql } from "drizzle-orm"

import { library as tLib } from "@/lib/i18n/vi/library"
import { studio as t } from "@/lib/i18n/vi/studio"
import type {
  EditRetryItemValues,
  ExtendBatchValues,
} from "@/lib/schemas/generation"
import { actorOf, logActivity } from "@/server/audit/activity"
import { withTx, type Tx } from "@/server/db"
import { BATCH_TOTAL_MAX, type AspectRatio } from "@/server/db/enums"
import {
  generationBatches,
  generationItems,
  promptTemplates,
} from "@/server/db/schema"
import { createRng } from "@/server/image/rng"

import { BatchAccessError, retryResetFields } from "./batch-control"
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

interface LockedBatch {
  id: string
  ownerId: string
  mode: string
  templateId: string | null
  userNote: string | null
  sceneText: string | null
  aspect: string
  logoPresetId: string | null
}

/** The batch, locked for the rest of the transaction (one extend / edit at a time: idx and count stay consistent). */
async function lockBatch(
  tx: Tx,
  batchId: string,
  actor: BatchActor
): Promise<LockedBatch> {
  const [batch] = await tx
    .select({
      id: generationBatches.id,
      ownerId: generationBatches.ownerId,
      mode: generationBatches.mode,
      templateId: generationBatches.templateId,
      userNote: generationBatches.userNote,
      sceneText: generationBatches.sceneText,
      aspect: generationBatches.aspect,
      logoPresetId: generationBatches.logoPresetId,
    })
    .from(generationBatches)
    .where(
      and(
        eq(generationBatches.id, batchId),
        isNull(generationBatches.deletedAt)
      )
    )
    .for("update")
  if (!batch || (actor.role !== "admin" && batch.ownerId !== actor.id))
    throw new BatchAccessError()
  return batch
}

interface PromptEdit {
  templateId: string | null
  note: string
  scene: string
  /** variations of the chosen template (empty without one) */
  variations: string[]
  /** template / text differ from the batch's: stored on the item */
  promptOverride: boolean
  /** the ratio to store on the item: null when it is the batch's */
  aspect: AspectRatio | null
}

/**
 * Check the template / text / ratio of a "Tạo tiếp" run or a "Sửa và tạo lại" image against the batch: the
 * template is the batch's, another one of the same mode, or none (compose only); compose needs a scene.
 */
async function resolvePromptEdit(
  tx: Tx,
  batch: LockedBatch,
  input: Pick<ExtendBatchValues, "templateId" | "note" | "scene" | "aspect">,
  actor: BatchActor
): Promise<PromptEdit> {
  const compose = batch.mode === "compose"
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
      throw new GenerationInputError(t.validation.templateMissing, "templateId")
    if (tpl.mode !== batch.mode)
      throw new GenerationInputError(t.validation.templateMode, "templateId")
    variations = tpl.variations
  } else if (!compose) {
    throw new GenerationInputError(t.validation.templateRequired, "templateId")
  }
  if (compose && !input.scene)
    throw new GenerationInputError(t.validation.sceneRequired, "scene")

  // only the text of the batch mode counts (the dialog shows one of the two)
  const note = compose ? "" : input.note
  const scene = compose ? input.scene : ""
  return {
    templateId: input.templateId,
    note,
    scene,
    variations,
    promptOverride:
      input.templateId !== batch.templateId ||
      note !== (batch.userNote ?? "").trim() ||
      scene !== (batch.sceneText ?? "").trim(),
    aspect: input.aspect && input.aspect !== batch.aspect ? input.aspect : null,
  }
}

/** generation_items prompt columns for an edit: the item's own values, or cleared (= the batch's). */
function promptColumns(edit: PromptEdit) {
  return edit.promptOverride
    ? {
        promptOverride: true,
        templateId: edit.templateId,
        userNote: edit.note || null,
        sceneText: edit.scene || null,
      }
    : {
        promptOverride: false,
        templateId: null,
        userNote: null,
        sceneText: null,
      }
}

/** Item count, highest idx and the variations already used in the batch (a new run avoids repeating them). */
async function batchItemStats(tx: Tx, batchId: string) {
  const [stats] = await tx
    .select({
      total: sql<number>`count(*)::int`,
      maxIdx: sql<number>`coalesce(max(${generationItems.idx}), -1)::int`,
      used: sql<
        (string | null)[]
      >`coalesce(array_agg(${generationItems.variation}), '{}')`,
    })
    .from(generationItems)
    .where(eq(generationItems.batchId, batchId))
  return {
    total: stats?.total ?? 0,
    maxIdx: stats?.maxIdx ?? -1,
    used: stats?.used ?? [],
  }
}

export async function extendBatch(
  input: ExtendBatchValues,
  actor: BatchActor,
  opts: { rng?: () => number } = {}
): Promise<ExtendBatchResult> {
  const created = await withTx(async (tx) => {
    const batch = await lockBatch(tx, input.batchId, actor)
    const stats = await batchItemStats(tx, batch.id)
    const room = BATCH_TOTAL_MAX - stats.total
    if (room <= 0)
      throw new GenerationInputError(tLib.extend.full(BATCH_TOTAL_MAX), "count")
    if (input.count > room)
      throw new GenerationInputError(
        tLib.extend.tooMany(room, BATCH_TOTAL_MAX),
        "count"
      )
    const edit = await resolvePromptEdit(tx, batch, input, actor)

    const rng = opts.rng ?? createRng(randomInt(0, 2 ** 31))
    const assigned = assignFreshVariations(
      edit.variations,
      // a new template has its own scenes: nothing of it was used yet
      input.templateId === batch.templateId ? stats.used : [],
      input.count,
      rng
    )
    const start = stats.maxIdx + 1
    const items = await tx
      .insert(generationItems)
      .values(
        assigned.map((variation, i) => ({
          batchId: batch.id,
          idx: start + i,
          variation,
          status: "queued",
          logoPresetId: batch.logoPresetId,
          aspect: edit.aspect,
          ...(edit.promptOverride ? promptColumns(edit) : {}),
        }))
      )
      .returning({ id: generationItems.id, idx: generationItems.idx })
    items.sort((a, b) => a.idx - b.idx)

    await tx
      .update(generationBatches)
      .set({ count: stats.total + items.length })
      .where(eq(generationBatches.id, batch.id))
    await recomputeBatch(tx, batch.id)
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "batch.extend",
      target: { type: "generation_batch", id: batch.id },
      metadata: {
        count: items.length,
        total: stats.total + items.length,
        promptOverride: edit.promptOverride,
        templateId: input.templateId,
        aspect: edit.aspect,
      },
    })
    return {
      batchId: batch.id,
      itemIds: items.map((i) => i.id),
      promptOverride: edit.promptOverride,
    }
  })

  const failed = await enqueueItems(created.itemIds)
  if (failed.length > 0) await markEnqueueFailed(created.batchId, failed)
  return { ...created, enqueueFailed: failed.length > 0 }
}

export interface EditRetryItemResult {
  batchId: string
  itemId: string
  /** the job could not be queued (item marked failed again) */
  enqueueFailed: boolean
  promptOverride: boolean
}

/** "Sửa và tạo lại" one failed image in place (same number in the batch). */
export async function editRetryItem(
  input: EditRetryItemValues,
  actor: BatchActor,
  opts: { rng?: () => number } = {}
): Promise<EditRetryItemResult> {
  const done = await withTx(async (tx) => {
    const [found] = await tx
      .select({ batchId: generationItems.batchId })
      .from(generationItems)
      .where(eq(generationItems.id, input.itemId))
    if (!found) throw new BatchAccessError()
    // batch first, then the item: the same lock order as extendBatch
    const batch = await lockBatch(tx, found.batchId, actor)
    const [item] = await tx
      .select({
        id: generationItems.id,
        status: generationItems.status,
        variation: generationItems.variation,
        promptOverride: generationItems.promptOverride,
        templateId: generationItems.templateId,
      })
      .from(generationItems)
      .where(eq(generationItems.id, input.itemId))
      .for("update")
    if (!item) throw new BatchAccessError()
    if (item.status !== "failed")
      throw new GenerationInputError(tLib.editRetry.notFailed)
    const edit = await resolvePromptEdit(tx, batch, input, actor)

    // another template has other scenes: pick a fresh one of it (the old variation belongs to the old template)
    const before = item.promptOverride ? item.templateId : batch.templateId
    let variation = item.variation
    if (edit.templateId !== before) {
      const stats = await batchItemStats(tx, batch.id)
      const rng = opts.rng ?? createRng(randomInt(0, 2 ** 31))
      variation =
        assignFreshVariations(
          edit.variations,
          edit.templateId === batch.templateId ? stats.used : [],
          1,
          rng
        )[0] ?? null
    }

    await tx
      .update(generationItems)
      .set({
        ...retryResetFields(),
        ...promptColumns(edit),
        aspect: edit.aspect,
        variation,
        // the old prompt described the failed run; the runner writes the new one
        promptFinal: null,
      })
      .where(
        and(
          eq(generationItems.id, item.id),
          eq(generationItems.status, "failed")
        )
      )
    await recomputeBatch(tx, batch.id)
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "item.retry",
      target: { type: "generation_batch", id: batch.id },
      metadata: {
        items: 1,
        edited: true,
        promptOverride: edit.promptOverride,
        templateId: edit.templateId,
        aspect: edit.aspect,
      },
    })
    return {
      batchId: batch.id,
      itemId: item.id,
      promptOverride: edit.promptOverride,
    }
  })

  const failed = await enqueueItems([done.itemId])
  if (failed.length > 0) await markEnqueueFailed(done.batchId, failed)
  return { ...done, enqueueFailed: failed.length > 0 }
}
