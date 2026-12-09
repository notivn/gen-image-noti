// Body of the "generate-item" job: ONE image of a batch (1 gateway request = 1 image, AGENTS.md rule 8).
//
//   queued --claim--> generating --gateway ok--> processing --pipeline + assets saved--> done
//                         |                                   \--> failed (processing error)
//                         \--> error policy (architecture.md §5):
//     usage_limit           account -> usage_limited (until retry-after / 1 h), item re-queued on another account
//     auth_failed           account -> auth_failed, item re-queued on another account
//     no_image / content_policy / bad_request   item failed with a Vietnamese reason (no retry)
//     timeout / busy / internal                 retry max 2 times with backoff, then failed
//     GATEWAY_UNAVAILABLE / no free slot        item stays queued, errorCode "waiting_account", job re-sent later
//
// Idempotent: a job that runs twice finds the item already claimed / finished and does nothing; counters are always
// recomputed from the items (batch-state.ts). Never holds a DB transaction across the gateway call.
// Framework-free (worker).
import { and, eq, inArray, lt, or, sql } from "drizzle-orm"

import { studio as tStudio } from "@/lib/i18n/vi/studio"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { db, withTx } from "@/server/db"
import type {
  AiProvider,
  AspectRatio,
  GenerationMode,
  ProviderPref,
} from "@/server/db/enums"
import {
  characters,
  generationBatches,
  generationItems,
  logoPresets,
  promptTemplates,
} from "@/server/db/schema"
import { generateImage } from "@/server/gateways"
import type {
  GatewayImage,
  GenerateImageInput,
  GenerateImageResult,
} from "@/server/gateways/types"
import { buildProductRefs } from "@/server/image/compose-refs"
import { processGeneratedImage } from "@/server/image/pipeline"
import type { JobContext } from "@/server/jobs/types"
import { getSetting } from "@/server/settings/app-settings"
import {
  getAsset,
  readAssetBuffer,
  saveAsset,
} from "@/server/storage/media-store"
import { isStoredMime } from "@/server/storage/paths"

import {
  DEFAULT_LIMIT_COOLDOWN_SEC,
  markAccount,
  recordImageSuccess,
} from "./account-health"
import { recomputeBatch } from "./batch-state"
import {
  enqueueItem,
  exifSeedFor,
  markEnqueueFailed,
  type GenerateItemJobData,
} from "./enqueue"
import { buildPrompt, type ImageRole } from "./prompt-builder"
import { countAccounts, pickSlot, type Slot } from "./scheduler"

const t = tStudio.worker

/** error_code of an item waiting for an account / the gateway (shown as a neutral state, not a failure) */
export const WAITING_ACCOUNT = "waiting_account"
/** timeout / busy / internal: retries after the first try */
export const MAX_TRANSIENT_RETRIES = 2
/** hard cap of claims per item (usage-limit / auth hops included) */
export const MAX_ATTEMPTS = 8
/** an item "generating"/"processing" for longer than this is considered abandoned (worker crash) */
export const STALE_AFTER_MS = 12 * 60_000
/** stop waiting for an account after this long */
export const MAX_WAIT_MS = 24 * 60 * 60_000
/** re-check delays (seconds) */
export const WAIT_BUSY_SEC = 15
export const WAIT_NO_ACCOUNT_SEC = 60
export const WAIT_GATEWAY_SEC = 60

/** codes of GatewayError (team brief [A]) */
export type GatewayErrorCode =
  | "auth_failed"
  | "usage_limit"
  | "no_image"
  | "content_policy"
  | "timeout"
  | "busy"
  | "bad_request"
  | "internal"
  | "GATEWAY_UNAVAILABLE"

interface GatewayErrorLike {
  code: GatewayErrorCode
  retryAfterSec?: number
  userMessage?: string
}

/** Duck-typed check so the runner does not depend on the class identity (bundles, test fakes). */
export function asGatewayError(e: unknown): GatewayErrorLike | null {
  if (!e || typeof e !== "object") return null
  const err = e as { name?: unknown; code?: unknown }
  return err.name === "GatewayError" && typeof err.code === "string"
    ? (e as GatewayErrorLike)
    : null
}

export interface RunnerDeps {
  generateImage: (input: GenerateImageInput) => Promise<GenerateImageResult>
  pickSlot: (
    pref: ProviderPref,
    opts: { exclude?: readonly string[] }
  ) => Promise<Slot | null>
  enqueue: (data: GenerateItemJobData, startAfterSec?: number) => Promise<void>
  now: () => Date
}

export const defaultRunnerDeps: RunnerDeps = {
  generateImage,
  pickSlot: (pref, opts) => pickSlot(pref, opts),
  enqueue: enqueueItem,
  now: () => new Date(),
}

export type RunOutcome =
  | { itemId: string; result: "done"; provider: AiProvider }
  | { itemId: string; result: "failed"; code: string }
  | { itemId: string; result: "waiting"; reason: string }
  | { itemId: string; result: "requeued"; code: string }
  | { itemId: string; result: "skipped"; reason: string }

interface ItemContext {
  id: string
  idx: number
  status: string
  attempts: number
  errorCode: string | null
  queuedAt: Date
  startedAt: Date | null
  variation: string | null
  batchId: string
  /** EXIF "now" of every version of this batch (output-versions re-renders use the same value) */
  batchCreatedAt: Date
  mode: GenerationMode
  ownerId: string
  templateId: string | null
  userNote: string | null
  sceneText: string | null
  aspect: AspectRatio
  providerPref: ProviderPref
  logoPresetId: string | null
  sourceAssetId: string | null
  productAssetId: string | null
  productMaskAssetId: string | null
  characterId: string | null
  batchDeleted: boolean
}

async function loadItem(itemId: string): Promise<ItemContext | null> {
  const [row] = await db
    .select({
      id: generationItems.id,
      idx: generationItems.idx,
      status: generationItems.status,
      attempts: generationItems.attempts,
      errorCode: generationItems.errorCode,
      queuedAt: generationItems.queuedAt,
      startedAt: generationItems.startedAt,
      variation: generationItems.variation,
      batchId: generationBatches.id,
      batchCreatedAt: generationBatches.createdAt,
      mode: generationBatches.mode,
      ownerId: generationBatches.ownerId,
      templateId: generationBatches.templateId,
      userNote: generationBatches.userNote,
      sceneText: generationBatches.sceneText,
      aspect: generationBatches.aspect,
      providerPref: generationBatches.providerPref,
      logoPresetId: generationBatches.logoPresetId,
      sourceAssetId: generationBatches.sourceAssetId,
      productAssetId: generationBatches.productAssetId,
      productMaskAssetId: generationBatches.productMaskAssetId,
      characterId: generationBatches.characterId,
      deletedAt: generationBatches.deletedAt,
    })
    .from(generationItems)
    .innerJoin(
      generationBatches,
      eq(generationBatches.id, generationItems.batchId)
    )
    .where(eq(generationItems.id, itemId))
  if (!row) return null
  const { deletedAt, ...rest } = row
  return {
    ...rest,
    mode: rest.mode as GenerationMode,
    aspect: rest.aspect as AspectRatio,
    providerPref: rest.providerPref as ProviderPref,
    batchDeleted: deletedAt !== null,
  }
}

/** Terminal failure of the item (+ batch recount). Only from a non-final state. */
async function failItem(
  item: ItemContext,
  code: string,
  message: string
): Promise<RunOutcome> {
  await withTx(async (tx) => {
    await tx
      .update(generationItems)
      .set({
        status: "failed",
        errorCode: code.slice(0, 60),
        errorMessage: message,
        finishedAt: new Date(),
      })
      .where(
        and(
          eq(generationItems.id, item.id),
          inArray(generationItems.status, [
            "queued",
            "generating",
            "processing",
          ])
        )
      )
    await recomputeBatch(tx, item.batchId)
  })
  return { itemId: item.id, result: "failed", code }
}

/** Back to the queue (claimed item that must run again later), then a new job. */
async function requeueItem(
  item: ItemContext,
  deps: RunnerDeps,
  next: GenerateItemJobData,
  delaySec: number,
  code: string,
  waiting?: { code: string; message: string }
): Promise<RunOutcome> {
  await withTx(async (tx) => {
    await tx
      .update(generationItems)
      .set({
        status: "queued",
        startedAt: null,
        errorCode: waiting?.code ?? null,
        errorMessage: waiting?.message ?? null,
      })
      .where(
        and(
          eq(generationItems.id, item.id),
          inArray(generationItems.status, ["generating", "processing"])
        )
      )
    await recomputeBatch(tx, item.batchId)
  })
  try {
    await deps.enqueue(next, delaySec)
  } catch (e) {
    console.error(
      `[generate-item] re-enqueue ${item.id} failed: ${safeErrorForLog(e)}`
    )
    await markEnqueueFailed(item.batchId, [item.id])
    return { itemId: item.id, result: "failed", code: "enqueue_failed" }
  }
  return { itemId: item.id, result: "requeued", code }
}

/** Item stays queued with a neutral "waiting" reason; the job is sent again after `delaySec`. */
async function waitForAccount(
  item: ItemContext,
  deps: RunnerDeps,
  data: GenerateItemJobData,
  message: string,
  delaySec: number
): Promise<RunOutcome> {
  await db
    .update(generationItems)
    .set({ errorCode: WAITING_ACCOUNT, errorMessage: message })
    .where(
      and(eq(generationItems.id, item.id), eq(generationItems.status, "queued"))
    )
  await deps.enqueue(data, delaySec)
  return { itemId: item.id, result: "waiting", reason: message }
}

/** Atomically take the item (queued, or abandoned by a crashed worker) for this account. */
async function claimItem(
  item: ItemContext,
  slot: Slot,
  now: Date
): Promise<boolean> {
  return withTx(async (tx) => {
    const staleBefore = new Date(now.getTime() - STALE_AFTER_MS)
    const claimed = await tx
      .update(generationItems)
      .set({
        status: "generating",
        startedAt: now,
        attempts: sql`${generationItems.attempts} + 1`,
        provider: slot.account.provider,
        aiAccountId: slot.account.id,
        errorCode: null,
        errorMessage: null,
      })
      .where(
        and(
          eq(generationItems.id, item.id),
          or(
            eq(generationItems.status, "queued"),
            and(
              inArray(generationItems.status, ["generating", "processing"]),
              lt(generationItems.startedAt, staleBefore)
            )
          )
        )
      )
      .returning({ id: generationItems.id })
    if (claimed.length === 0) return false
    await recomputeBatch(tx, item.batchId)
    return true
  })
}

function extOf(mime: string): string {
  return mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"
}

async function loadReferenceImages(item: ItemContext): Promise<
  | {
      ok: true
      images: Partial<Record<ImageRole, GatewayImage>>
      hasMask: boolean
      hasCharacter: boolean
    }
  | { ok: false }
> {
  const baseId =
    item.mode === "compose" ? item.productAssetId : item.sourceAssetId
  if (!baseId) return { ok: false }
  const baseAsset = await getAsset(baseId)
  const base = baseAsset ? await readAssetBuffer(baseAsset) : null
  if (!baseAsset || !base) return { ok: false }
  const baseMime = baseAsset.mime
  const images: Partial<Record<ImageRole, GatewayImage>> = {}
  const baseRole: ImageRole = item.mode === "compose" ? "product" : "source"
  images[baseRole] = {
    buffer: base,
    mime: baseMime,
    fileName: `${baseRole}.${extOf(baseMime)}`,
  }

  let hasMask = false
  if (item.productMaskAssetId) {
    const mask = await readAssetBuffer(item.productMaskAssetId)
    const refs = mask ? await buildProductRefs(base, mask) : null
    if (refs) {
      hasMask = true
      images.product_highlight = {
        buffer: refs.highlight,
        mime: "image/png",
        fileName: "product_highlight.png",
      }
      images.product_crop = {
        buffer: refs.crop,
        mime: "image/png",
        fileName: "product_crop.png",
      }
    }
  }

  let hasCharacter = false
  if (item.mode === "compose" && item.characterId) {
    const [ch] = await db
      .select({ assetId: characters.assetId })
      .from(characters)
      .where(eq(characters.id, item.characterId))
    const chAsset = ch ? await getAsset(ch.assetId) : null
    const buf = chAsset ? await readAssetBuffer(chAsset) : null
    if (chAsset && buf) {
      const mime = chAsset.mime
      images.character = {
        buffer: buf,
        mime,
        fileName: `character.${extOf(mime)}`,
      }
      hasCharacter = true
    }
  }
  return { ok: true, images, hasMask, hasCharacter }
}

async function loadLogo(presetId: string | null): Promise<
  | {
      png: Buffer
      placement: {
        row: number
        col: number
        opacity: number
        scale: number
        padding: number
      }
    }
  | undefined
> {
  if (!presetId) return undefined
  const [preset] = await db
    .select()
    .from(logoPresets)
    .where(eq(logoPresets.id, presetId))
  if (!preset) return undefined
  const png = await readAssetBuffer(preset.assetId)
  if (!png) return undefined
  return {
    png,
    placement: {
      row: preset.cellRow,
      col: preset.cellCol,
      opacity: Math.min(1, Math.max(0, Number(preset.opacity))),
      scale: Math.min(1, Math.max(0.1, Number(preset.scale))),
      // logo-grid.ts accepts padding up to 0.4 of the cell (the column allows 0.5)
      padding: Math.min(0.4, Math.max(0, Number(preset.padding))),
    },
  }
}

/** Run one generate-item job. Never throws for expected failures (they are written on the item). */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function runGenerateItem(
  data: GenerateItemJobData,
  ctx: Pick<JobContext, "signal" | "log">,
  deps: RunnerDeps = defaultRunnerDeps
): Promise<RunOutcome> {
  const itemId = data.itemId
  // malformed payload (not a uuid): nothing to run, and a SQL cast error would only be noise
  if (typeof itemId !== "string" || !UUID_RE.test(itemId)) {
    ctx.log("generate-item: invalid itemId, skipped")
    return { itemId, result: "skipped", reason: "missing" }
  }
  const item = await loadItem(itemId)
  if (!item) return { itemId, result: "skipped", reason: "missing" }
  const now = deps.now()

  if (item.batchDeleted) {
    if (item.status === "queued") {
      await withTx(async (tx) => {
        await tx
          .update(generationItems)
          .set({ status: "cancelled", finishedAt: now })
          .where(
            and(
              eq(generationItems.id, item.id),
              eq(generationItems.status, "queued")
            )
          )
        await recomputeBatch(tx, item.batchId)
      })
    }
    return { itemId, result: "skipped", reason: "batch_deleted" }
  }
  if (
    item.status === "done" ||
    item.status === "failed" ||
    item.status === "cancelled"
  )
    return { itemId, result: "skipped", reason: item.status }
  if (
    item.status !== "queued" &&
    item.startedAt &&
    now.getTime() - item.startedAt.getTime() < STALE_AFTER_MS
  )
    return { itemId, result: "skipped", reason: "running" }

  if (item.attempts >= MAX_ATTEMPTS)
    return failItem(item, "too_many_attempts", t.tooManyAttempts)
  if (
    item.status === "queued" &&
    item.errorCode === WAITING_ACCOUNT &&
    now.getTime() - item.queuedAt.getTime() > MAX_WAIT_MS
  )
    return failItem(item, "waiting_timeout", t.waitingTooLong)

  // 1. account slot
  const slot = await deps.pickSlot(item.providerPref, { exclude: data.exclude })
  if (!slot) {
    const configured = await countAccounts(item.providerPref)
    return configured === 0
      ? waitForAccount(
          item,
          deps,
          data,
          t.waitingNoAccount,
          WAIT_NO_ACCOUNT_SEC
        )
      : waitForAccount(item, deps, data, t.waitingAccount, WAIT_BUSY_SEC)
  }

  // 2. gateway call (slot held only for this part)
  let generated: GenerateImageResult
  let provider: AiProvider
  try {
    if (!(await claimItem(item, slot, now)))
      return { itemId, result: "skipped", reason: "claimed" }
    provider = slot.account.provider

    const refs = await loadReferenceImages(item)
    if (!refs.ok) return failItem(item, "source_missing", t.sourceMissing)
    let templateBody: string | null = null
    if (item.templateId) {
      const [tpl] = await db
        .select({ body: promptTemplates.body })
        .from(promptTemplates)
        .where(eq(promptTemplates.id, item.templateId))
      templateBody = tpl?.body ?? null
    }
    const built = buildPrompt({
      mode: item.mode,
      provider,
      aspect: item.aspect,
      templateBody,
      variation: item.variation,
      note: item.userNote,
      scene: item.sceneText,
      hasMask: refs.hasMask,
      hasCharacter: refs.hasCharacter,
    })
    await db
      .update(generationItems)
      .set({ promptFinal: built.prompt })
      .where(eq(generationItems.id, item.id))

    const images = built.imageRoles
      .map((role) => refs.images[role])
      .filter((img): img is GatewayImage => !!img)
    ctx.log(
      `item ${item.id} -> ${provider} account ${slot.account.id} (${images.length} refs)`
    )
    generated = await deps.generateImage({
      account: {
        id: slot.account.id,
        provider,
        gatewayRef: slot.account.gatewayRef,
        defaultModel: slot.account.defaultModel,
      },
      prompt: built.prompt,
      images,
      ...(built.size ? { size: built.size } : {}),
      ...(slot.account.defaultModel
        ? { model: slot.account.defaultModel }
        : {}),
      signal: ctx.signal,
    })
  } catch (e) {
    await slot.release()
    return await handleGenerationError(e, item, slot, data, deps, ctx)
  } finally {
    // every exit of the gateway part (including "source missing") frees the account slot
    await slot.release()
  }
  await recordImageSuccess(slot.account.id).catch((e) =>
    ctx.log(`images_today update failed: ${safeErrorForLog(e)}`)
  )

  // 3. post-processing + files
  try {
    await db
      .update(generationItems)
      .set({ status: "processing", model: generated.model ?? null })
      .where(
        and(
          eq(generationItems.id, item.id),
          eq(generationItems.status, "generating")
        )
      )
    const settings = await getSetting("image_processing")
    const logo = await loadLogo(item.logoPresetId)
    const processed = await processGeneratedImage({
      raw: generated.buffer,
      provider,
      watermarkRemoval: settings.watermarkRemoval,
      ...(logo ? { logo } : {}),
      exif: {
        ...(settings.phoneDevices?.length
          ? { devices: settings.phoneDevices }
          : {}),
        daysBack: settings.exifDaysBack,
        seed: exifSeedFor(item.batchId),
        sequence: item.idx,
        now: item.batchCreatedAt,
        timeZone: process.env.APP_TIMEZONE || undefined,
      },
      jpgQuality: settings.jpgQuality,
    })

    const finished = await withTx(async (tx) => {
      const owner = item.ownerId
      const raw = isStoredMime(generated.mime)
        ? await saveAsset(
            {
              buffer: generated.buffer,
              kind: "raw",
              mime: generated.mime,
              ownerId: owner,
            },
            tx
          )
        : null
      const master = settings.keepMaster
        ? await saveAsset(
            {
              buffer: processed.master.buffer,
              kind: "master",
              mime: "image/png",
              width: processed.master.width,
              height: processed.master.height,
              ownerId: owner,
            },
            tx
          )
        : null
      const output = await saveAsset(
        {
          buffer: processed.jpg.buffer,
          kind: "output",
          mime: "image/jpeg",
          width: processed.master.width,
          height: processed.master.height,
          ownerId: owner,
          downloadName: processed.jpg.fileName,
        },
        tx
      )
      const thumb = await saveAsset(
        {
          buffer: processed.thumb.buffer,
          kind: "thumb",
          mime: "image/webp",
          ownerId: owner,
        },
        tx
      )
      const updated = await tx
        .update(generationItems)
        .set({
          status: "done",
          rawAssetId: raw?.id ?? null,
          masterAssetId: master?.id ?? null,
          outputAssetId: output.id,
          thumbAssetId: thumb.id,
          watermarkRemoved:
            provider === "gemini" ? processed.watermark.removed : null,
          watermarkTier:
            provider === "gemini"
              ? (processed.watermark.tier ?? processed.watermark.reason ?? null)
              : null,
          exif: processed.exif as unknown as Record<string, unknown>,
          logoPresetId: logo ? item.logoPresetId : null,
          errorCode: null,
          errorMessage: null,
          finishedAt: new Date(),
        })
        .where(
          and(
            eq(generationItems.id, item.id),
            eq(generationItems.status, "processing")
          )
        )
        .returning({ id: generationItems.id })
      if (updated.length === 0) return false
      await recomputeBatch(tx, item.batchId)
      return true
    })
    if (!finished) return { itemId, result: "skipped", reason: "state_changed" }
    ctx.log(
      `item ${item.id} done in ${processed.timingsMs.total} ms pipeline (watermark ${processed.watermark.removed ? "removed" : "none"})`
    )
    return { itemId, result: "done", provider }
  } catch (e) {
    ctx.log(`item ${item.id} processing failed: ${safeErrorForLog(e)}`)
    return failItem(item, "processing_failed", t.processingFailed)
  }
}

async function handleGenerationError(
  e: unknown,
  item: ItemContext,
  slot: Slot,
  data: GenerateItemJobData,
  deps: RunnerDeps,
  ctx: Pick<JobContext, "signal" | "log">
): Promise<RunOutcome> {
  const account = slot.account
  // worker shutting down: give the item back, it runs again after the restart
  if (ctx.signal.aborted) return requeueItem(item, deps, data, 5, "aborted")

  const gw = asGatewayError(e)
  if (!gw) {
    ctx.log(`item ${item.id} failed: ${safeErrorForLog(e)}`)
    return failItem(item, "internal", t.internal)
  }
  ctx.log(`item ${item.id} gateway error ${gw.code} on account ${account.id}`)
  const exclude = [...new Set([...(data.exclude ?? []), account.id])].slice(-10)
  switch (gw.code) {
    case "usage_limit": {
      const sec =
        gw.retryAfterSec && gw.retryAfterSec > 0
          ? gw.retryAfterSec
          : DEFAULT_LIMIT_COOLDOWN_SEC
      await markAccount(account.id, "usage_limited", {
        limitedUntil: new Date(deps.now().getTime() + sec * 1000),
        lastError: gw.userMessage ?? null,
      })
      return requeueItem(item, deps, { ...data, exclude }, 2, gw.code)
    }
    case "auth_failed":
      await markAccount(account.id, "auth_failed", {
        lastError: gw.userMessage ?? null,
      })
      return requeueItem(item, deps, { ...data, exclude }, 2, gw.code)
    case "no_image":
      return failItem(item, gw.code, t.noImage)
    case "content_policy":
      return failItem(item, gw.code, t.contentPolicy)
    case "bad_request":
      return failItem(item, gw.code, t.badRequest)
    case "timeout":
    case "busy":
    case "internal": {
      const retry = data.retry ?? 0
      if (retry >= MAX_TRANSIENT_RETRIES)
        return failItem(item, gw.code, t.transient)
      const backoff =
        gw.retryAfterSec && gw.retryAfterSec > 0
          ? gw.retryAfterSec
          : 20 * 2 ** retry
      return requeueItem(
        item,
        deps,
        { ...data, retry: retry + 1 },
        backoff,
        gw.code
      )
    }
    case "GATEWAY_UNAVAILABLE":
      return requeueItem(item, deps, data, WAIT_GATEWAY_SEC, gw.code, {
        code: WAITING_ACCOUNT,
        message: t.waitingGateway,
      })
    default:
      return failItem(item, "internal", t.internal)
  }
}
