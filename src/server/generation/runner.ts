// Body of the "generate-item" job: ONE image of a batch (1 gateway request = 1 image, AGENTS.md rule 8).
//
//   queued --claim--> generating --gateway ok--> processing --pipeline + assets saved--> done
//                         |                                   \--> failed (processing error)
//                         \--> error policy (architecture.md §5):
//     usage_limit           Gemini: account -> usage_limited (until retry-after / 1 h). ChatGPT: the gateway picks the
//                           pool account itself, so the app row is NOT marked; an account sync is requested and an
//                           exhausted pool (no_available_account) pauses every ChatGPT row for a few minutes.
//                           Item re-queued, preferring another account.
//     auth_failed           Gemini: account -> auth_failed. ChatGPT: account sync requested (row untouched). Re-queued.
//     no_image / content_policy / bad_request   item failed with a Vietnamese reason (no retry)
//     timeout / busy / internal                 retry max 2 times with backoff, then failed
//     GATEWAY_UNAVAILABLE   that Gemini instance (ChatGPT: the whole provider, one gateway) paused for a few minutes,
//                           item back to queued as "waiting" preferring another account; the hop is not counted in
//                           MAX_ATTEMPTS
//     no free slot          item stays queued, errorCode "waiting_account", job re-sent later (15 s, slower after
//                           5 min of waiting, max 5 min)
// `exclude` (accounts that just failed this item) is a preference: when nothing else is free the pick runs without it.
// A batch cancelled while the item ran: the item is cancelled instead of re-queued (batch-state.ts
// itemCancelRequested). Items abandoned by a dead worker are recovered by reaper.ts.
//
// Idempotent: a job that runs twice finds the item already claimed / finished and does nothing; counters are always
// recomputed from the items (batch-state.ts). Never holds a DB transaction across the gateway call.
// Framework-free (worker).
import { and, eq, inArray, not, or, sql } from "drizzle-orm"

import { studio as tStudio } from "@/lib/i18n/vi/studio"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { db, withTx, type DbOrTx } from "@/server/db"
import type {
  AiProvider,
  AspectRatio,
  GenerationMode,
  ProviderPref,
} from "@/server/db/enums"
import {
  backgrounds,
  characters,
  generationBatches,
  generationItems,
  logoPresets,
  promptTemplates,
} from "@/server/db/schema"
import { generateImage } from "@/server/gateways"
import { isChatgptPoolExhausted } from "@/server/gateways/errors"
import type {
  GatewayImage,
  GenerateImageInput,
  GenerateImageResult,
} from "@/server/gateways/types"
import { buildProductRefs } from "@/server/image/compose-refs"
import { fitImageBytes } from "@/server/image/fit-bytes"
import { processGeneratedImage } from "@/server/image/pipeline"
import type { JobContext } from "@/server/jobs/types"
import { listBackgroundImages } from "@/server/services/backgrounds"
import { listCharacterImages } from "@/server/services/characters"
import { getSetting } from "@/server/settings/app-settings"
import {
  getAsset,
  readAssetBuffer,
  removeAssetFile,
  saveAsset,
  type Asset,
} from "@/server/storage/media-store"
import { isStoredMime } from "@/server/storage/paths"

import { aiAccounts as tAi } from "@/lib/i18n/vi/ai-accounts"

import {
  coolDown,
  DEFAULT_LIMIT_COOLDOWN_SEC,
  markAccount,
  recordImageSuccess,
  requestAccountSync,
  SHORT_COOLDOWN_SEC,
} from "./account-health"
import { itemCancelRequested, recomputeBatch } from "./batch-state"
import { placementFromPresetRow, type LogoPlacement } from "@/lib/logo-grid"

import { pickCharacterImage } from "./character-pose"
import {
  abandonedSql,
  isAbandoned,
  STALE_AFTER_MS,
  startHeartbeat,
} from "./liveness"
import {
  enqueueItem,
  exifSeedFor,
  markEnqueueFailed,
  type GenerateItemJobData,
} from "./enqueue"
import { getBatchProducts, type BatchProduct } from "./batch-products"
import {
  buildPrompt,
  productItemRole,
  type ComposeProductRef,
  type ImageRole,
} from "./prompt-builder"
import { countAccounts, pickSlot, type Slot } from "./scheduler"

const t = tStudio.worker

/** error_code of an item waiting for an account / the gateway (shown as a neutral state, not a failure) */
export const WAITING_ACCOUNT = "waiting_account"
/** timeout / busy / internal: retries after the first try */
export const MAX_TRANSIENT_RETRIES = 2
/** hard cap of claims per item (usage-limit / auth hops included) */
export const MAX_ATTEMPTS = 8
/** an item "generating"/"processing" for longer than this is considered abandoned (worker crash); see liveness.ts */
export { STALE_AFTER_MS }
/** time kept after the SynthID step for render + files + the final transaction, before STALE_AFTER_MS */
const SYNTHID_SAFETY_MS = 90_000
/** stop waiting for an account after this long */
export const MAX_WAIT_MS = 24 * 60 * 60_000
/** re-check delays (seconds) */
export const WAIT_BUSY_SEC = 15
export const WAIT_NO_ACCOUNT_SEC = 60
/** re-try after GATEWAY_UNAVAILABLE: short, the dead gateway is paused (SHORT_COOLDOWN_SEC) so the next pick avoids it */
export const WAIT_GATEWAY_SEC = 10
/** waiting re-checks keep their base delay this long, then the delay doubles every WAIT_BACKOFF_STEP_MS ... */
export const WAIT_BACKOFF_AFTER_MS = 5 * 60_000
const WAIT_BACKOFF_STEP_MS = 5 * 60_000
/** ... up to this (pg-boss job volume of items waiting for hours) */
export const WAIT_MAX_SEC = 5 * 60

/** Delay of the next "waiting for an account" re-check: `base` first, then doubling, capped at WAIT_MAX_SEC. */
export function waitDelaySec(baseSec: number, waitedMs: number): number {
  if (waitedMs <= WAIT_BACKOFF_AFTER_MS) return baseSec
  const steps = (waitedMs - WAIT_BACKOFF_AFTER_MS) / WAIT_BACKOFF_STEP_MS
  return Math.min(WAIT_MAX_SEC, Math.round(baseSec * 2 ** steps))
}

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
  /** gateway machine code (chatgpt2api error.code) */
  upstreamCode?: string
  detail?: string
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
  /** ask for a (throttled, background) refresh of ai_accounts from the gateways; never throws */
  syncAccounts: () => void
  /** pause EVERY account of a provider for `seconds` (ChatGPT: one gateway, one pool) */
  coolDownProvider: (
    provider: AiProvider,
    seconds: number,
    lastError: string | null
  ) => Promise<void>
}

export const defaultRunnerDeps: RunnerDeps = {
  generateImage,
  pickSlot: (pref, opts) => pickSlot(pref, opts),
  enqueue: enqueueItem,
  now: () => new Date(),
  syncAccounts: () => {
    requestAccountSync()
  },
  coolDownProvider: (provider, seconds, lastError) =>
    coolDown({ provider }, seconds, lastError),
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
  heartbeatAt: Date | null
  variation: string | null
  batchId: string
  /** EXIF "now" of every version of this batch (output-versions re-renders use the same value) */
  batchCreatedAt: Date
  mode: GenerationMode
  ownerId: string
  /** effective prompt inputs: the item's own when it has prompt_override ("Tạo thêm ảnh"), else the batch's */
  templateId: string | null
  userNote: string | null
  sceneText: string | null
  aspect: AspectRatio
  providerPref: ProviderPref
  logoPresetId: string | null
  sourceAssetId: string | null
  /** feedback: painted area of the source (compose products: batch-products.ts) */
  productMaskAssetId: string | null
  characterId: string | null
  backgroundId: string | null
  batchDeleted: boolean
  /** the batch was cancelled after this item was queued: it must not (re)start */
  cancelRequested: boolean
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
      heartbeatAt: generationItems.heartbeatAt,
      variation: generationItems.variation,
      batchId: generationBatches.id,
      batchCreatedAt: generationBatches.createdAt,
      mode: generationBatches.mode,
      ownerId: generationBatches.ownerId,
      templateId: generationBatches.templateId,
      userNote: generationBatches.userNote,
      sceneText: generationBatches.sceneText,
      promptOverride: generationItems.promptOverride,
      itemTemplateId: generationItems.templateId,
      itemUserNote: generationItems.userNote,
      itemSceneText: generationItems.sceneText,
      // "Tạo tiếp" / "Sửa và tạo lại" with another ratio: the item's own, else the batch's
      aspect: sql<string>`coalesce(${generationItems.aspect}, ${generationBatches.aspect})`,
      providerPref: generationBatches.providerPref,
      logoPresetId: generationBatches.logoPresetId,
      sourceAssetId: generationBatches.sourceAssetId,
      productMaskAssetId: generationBatches.productMaskAssetId,
      characterId: generationBatches.characterId,
      backgroundId: generationBatches.backgroundId,
      deletedAt: generationBatches.deletedAt,
      cancelRequested: itemCancelRequested(),
    })
    .from(generationItems)
    .innerJoin(
      generationBatches,
      eq(generationBatches.id, generationItems.batchId)
    )
    .where(eq(generationItems.id, itemId))
  if (!row) return null
  const {
    deletedAt,
    promptOverride,
    itemTemplateId,
    itemUserNote,
    itemSceneText,
    ...rest
  } = row
  return {
    ...rest,
    // "Tạo thêm ảnh" with an edited prompt: the item's own template / text replace the batch's (even when null)
    ...(promptOverride
      ? {
          templateId: itemTemplateId,
          userNote: itemUserNote,
          sceneText: itemSceneText,
        }
      : {}),
    mode: rest.mode as GenerationMode,
    aspect: rest.aspect as AspectRatio,
    providerPref: rest.providerPref as ProviderPref,
    batchDeleted: deletedAt !== null,
    cancelRequested: rest.cancelRequested === true,
  }
}

/** queued / abandoned item of a cancelled (or deleted) batch -> cancelled (+ batch recount). */
async function cancelItem(item: ItemContext, now: Date): Promise<void> {
  await withTx(async (tx) => {
    await tx
      .update(generationItems)
      .set({ status: "cancelled", finishedAt: now })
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

/**
 * Back to the queue (claimed item that must run again later), then a new job. When the batch was cancelled meanwhile
 * the item is cancelled instead (no new job). `refundAttempt`: the hop was not the item's fault (gateway down, worker
 * stopping) and does not count toward MAX_ATTEMPTS.
 */
async function requeueItem(
  item: ItemContext,
  deps: RunnerDeps,
  next: GenerateItemJobData,
  delaySec: number,
  code: string,
  opts: {
    waiting?: { code: string; message: string }
    refundAttempt?: boolean
  } = {}
): Promise<RunOutcome> {
  const { waiting, refundAttempt } = opts
  const cancelled = await withTx(async (tx) => {
    // batch row first (same lock order as cancelBatch): a concurrent cancel is either seen here or sees this item queued
    await tx
      .select({ id: generationBatches.id })
      .from(generationBatches)
      .where(eq(generationBatches.id, item.batchId))
      .for("update")
    const running = and(
      eq(generationItems.id, item.id),
      inArray(generationItems.status, ["generating", "processing"])
    )
    const stopped = await tx
      .update(generationItems)
      .set({ status: "cancelled", finishedAt: new Date() })
      .where(and(running, itemCancelRequested()))
      .returning({ id: generationItems.id })
    if (stopped.length === 0)
      await tx
        .update(generationItems)
        .set({
          status: "queued",
          startedAt: null,
          heartbeatAt: null,
          errorCode: waiting?.code ?? null,
          errorMessage: waiting?.message ?? null,
          ...(refundAttempt
            ? { attempts: sql`greatest(${generationItems.attempts} - 1, 0)` }
            : {}),
        })
        .where(running)
    await recomputeBatch(tx, item.batchId)
    return stopped.length > 0
  })
  if (cancelled)
    return { itemId: item.id, result: "skipped", reason: "cancelled" }
  // the item ran, so a previous wait is over (waitSince restarts with the next wait)
  const data: GenerateItemJobData = { ...next }
  delete data.waitSince
  try {
    await deps.enqueue(data, delaySec)
  } catch (e) {
    console.error(
      `[generate-item] re-enqueue ${item.id} failed: ${safeErrorForLog(e)}`
    )
    await markEnqueueFailed(item.batchId, [item.id])
    return { itemId: item.id, result: "failed", code: "enqueue_failed" }
  }
  return { itemId: item.id, result: "requeued", code }
}

/**
 * Item stays queued with a neutral "waiting" reason; the job is sent again after `baseDelaySec` (growing after
 * WAIT_BACKOFF_AFTER_MS of waiting). The exclude list is dropped: after the wait every account is welcome again.
 */
async function waitForAccount(
  item: ItemContext,
  deps: RunnerDeps,
  data: GenerateItemJobData,
  message: string,
  baseDelaySec: number
): Promise<RunOutcome> {
  await db
    .update(generationItems)
    .set({ errorCode: WAITING_ACCOUNT, errorMessage: message })
    .where(
      and(eq(generationItems.id, item.id), eq(generationItems.status, "queued"))
    )
  const now = deps.now().getTime()
  const waitSince =
    typeof data.waitSince === "number" && data.waitSince <= now
      ? data.waitSince
      : now
  const next: GenerateItemJobData = {
    itemId: data.itemId,
    ...(data.retry ? { retry: data.retry } : {}),
    waitSince,
  }
  try {
    await deps.enqueue(next, waitDelaySec(baseDelaySec, now - waitSince))
  } catch (e) {
    console.error(
      `[generate-item] re-enqueue ${item.id} failed: ${safeErrorForLog(e)}`
    )
    await markEnqueueFailed(item.batchId, [item.id])
    return { itemId: item.id, result: "failed", code: "enqueue_failed" }
  }
  return { itemId: item.id, result: "waiting", reason: message }
}

/** Atomically take the item (queued, or abandoned by a crashed worker) for this account. */
async function claimItem(
  item: ItemContext,
  slot: Slot,
  now: Date
): Promise<boolean> {
  return withTx(async (tx) => {
    const claimed = await tx
      .update(generationItems)
      .set({
        status: "generating",
        startedAt: now,
        heartbeatAt: now,
        attempts: sql`${generationItems.attempts} + 1`,
        provider: slot.account.provider,
        aiAccountId: slot.account.id,
        errorCode: null,
        errorMessage: null,
      })
      .where(
        and(
          eq(generationItems.id, item.id),
          or(eq(generationItems.status, "queued"), abandonedSql(now)),
          not(itemCancelRequested())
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

/** compose with 2+ products: one reference per product (its `focus` crop, or the plain photo when the mask is empty) */
async function loadProductItems(
  products: readonly BatchProduct[],
  images: Partial<Record<ImageRole, GatewayImage>>
): Promise<ComposeProductRef[] | null> {
  const refs: ComposeProductRef[] = []
  for (const [i, p] of products.entries()) {
    const asset = await getAsset(p.assetId)
    const photo = asset ? await readAssetBuffer(asset) : null
    if (!asset || !photo) return null
    const mask = p.maskAssetId ? await readAssetBuffer(p.maskAssetId) : null
    const built = mask ? await buildProductRefs(photo, mask) : null
    const role = productItemRole(i)
    images[role] = built
      ? {
          buffer: built.focus,
          mime: built.mime,
          fileName: `${role}.${extOf(built.mime)}`,
        }
      : {
          buffer: photo,
          mime: asset.mime,
          fileName: `${role}.${extOf(asset.mime)}`,
        }
    refs.push({ outlined: !!built, label: p.label })
  }
  return refs
}

async function loadReferenceImages(item: ItemContext): Promise<
  | {
      ok: true
      images: Partial<Record<ImageRole, GatewayImage>>
      hasMask: boolean
      hasCharacter: boolean
      hasBackground: boolean
      /** compose with 2+ products (else undefined) */
      products?: ComposeProductRef[]
    }
  | { ok: false; code: "source_missing" | "character_missing" }
> {
  const images: Partial<Record<ImageRole, GatewayImage>> = {}
  const compose = item.mode === "compose"
  const products = compose ? await getBatchProducts(item.batchId) : []
  let productRefs: ComposeProductRef[] | undefined
  if (products.length >= 2) {
    const refs = await loadProductItems(products, images)
    if (!refs) return { ok: false, code: "source_missing" }
    productRefs = refs
  }
  const first = products[0]
  const baseId = compose ? first?.assetId : item.sourceAssetId
  if (!baseId) return { ok: false, code: "source_missing" }
  const baseAsset = await getAsset(baseId)
  const base = baseAsset ? await readAssetBuffer(baseAsset) : null
  if (!baseAsset || !base) return { ok: false, code: "source_missing" }
  const baseMime = baseAsset.mime
  const baseRole: ImageRole = compose ? "product" : "source"
  images[baseRole] = {
    buffer: base,
    mime: baseMime,
    fileName: `${baseRole}.${extOf(baseMime)}`,
  }

  let hasMask = false
  const maskId = compose
    ? (first?.maskAssetId ?? null)
    : item.productMaskAssetId
  if (maskId && !productRefs) {
    const mask = await readAssetBuffer(maskId)
    const refs = mask ? await buildProductRefs(base, mask) : null
    if (refs) {
      hasMask = true
      images.product_highlight = {
        buffer: refs.highlight,
        mime: refs.mime,
        fileName: `product_highlight.${extOf(refs.mime)}`,
      }
      images.product_crop = {
        buffer: refs.crop,
        mime: refs.mime,
        fileName: `product_crop.${extOf(refs.mime)}`,
      }
    }
  }

  let hasCharacter = false
  if (item.mode === "compose" && item.characterId) {
    const [ch] = await db
      .select({ assetId: characters.assetId })
      .from(characters)
      .where(eq(characters.id, item.characterId))
    // several sample photos: this item's pose (seeded by batch + idx, so a retry keeps it); none listed -> the cover
    const photos = ch
      ? ((await listCharacterImages([item.characterId])).get(
          item.characterId
        ) ?? [])
      : []
    const picked = pickCharacterImage(photos, item.batchId, item.idx)?.assetId
    // the picked pose, else the cover (its file may be gone while the row is still listed)
    for (const photoId of new Set([picked, ch?.assetId])) {
      if (!photoId) continue
      const chAsset = await getAsset(photoId)
      const buf = chAsset ? await readAssetBuffer(chAsset) : null
      if (!chAsset || !buf) continue
      const mime = chAsset.mime
      images.character = {
        buffer: buf,
        mime,
        fileName: `character.${extOf(mime)}`,
      }
      hasCharacter = true
      break
    }
    // never generate a compose image without the batch's person: the AI would invent someone else
    if (!hasCharacter) return { ok: false, code: "character_missing" }
  }
  let hasBackground = false
  if (item.backgroundId) {
    const [bg] = await db
      .select({ assetId: backgrounds.assetId })
      .from(backgrounds)
      .where(eq(backgrounds.id, item.backgroundId))
    // several angles: this item's angle (own seed, so it does not move in step with the character's pose)
    const photos = bg
      ? ((await listBackgroundImages([item.backgroundId])).get(
          item.backgroundId
        ) ?? [])
      : []
    const photoId =
      pickCharacterImage(photos, `${item.batchId}:background`, item.idx)
        ?.assetId ?? bg?.assetId
    const bgAsset = photoId ? await getAsset(photoId) : null
    const buf = bgAsset ? await readAssetBuffer(bgAsset) : null
    if (bgAsset && buf) {
      images.background = {
        buffer: buf,
        mime: bgAsset.mime,
        fileName: `background.${extOf(bgAsset.mime)}`,
      }
      hasBackground = true
    }
  }
  return {
    ok: true,
    images,
    hasMask,
    hasCharacter,
    hasBackground,
    products: productRefs,
  }
}

async function loadLogo(
  presetId: string | null
): Promise<{ png: Buffer; placement: LogoPlacement } | undefined> {
  if (!presetId) return undefined
  const [preset] = await db
    .select()
    .from(logoPresets)
    .where(eq(logoPresets.id, presetId))
  if (!preset) return undefined
  const png = await readAssetBuffer(preset.assetId)
  if (!png) return undefined
  // same mapping as the Thư viện "Chèn logo" render (free center, cell fallback, padding capped at 0.4)
  return { png, placement: placementFromPresetRow(preset) }
}

/** Run one generate-item job. Never throws for expected failures (they are written on the item). */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function runGenerateItem(
  data: GenerateItemJobData,
  ctx: Pick<JobContext, "signal" | "log">,
  deps: RunnerDeps = defaultRunnerDeps
): Promise<RunOutcome> {
  // heartbeat from the claim to the end of this run (liveness.ts): a dead worker's item is recovered in minutes
  const heartbeat = { stop: () => {} }
  try {
    return await runClaimedItem(data, ctx, deps, (id) => {
      heartbeat.stop = startHeartbeat(id, ctx.log)
    })
  } finally {
    heartbeat.stop()
  }
}

async function runClaimedItem(
  data: GenerateItemJobData,
  ctx: Pick<JobContext, "signal" | "log">,
  deps: RunnerDeps,
  onClaimed: (itemId: string) => void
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
  if (item.status !== "queued" && item.startedAt && !isAbandoned(item, now))
    return { itemId, result: "skipped", reason: "running" }
  // "Huỷ lô" after this item was queued (e.g. an abandoned item of a cancelled batch): never start it again
  if (item.cancelRequested) {
    await cancelItem(item, now)
    return { itemId, result: "skipped", reason: "cancelled" }
  }

  if (item.attempts >= MAX_ATTEMPTS)
    return failItem(item, "too_many_attempts", t.tooManyAttempts)
  if (
    item.status === "queued" &&
    item.errorCode === WAITING_ACCOUNT &&
    now.getTime() - item.queuedAt.getTime() > MAX_WAIT_MS
  )
    return failItem(item, "waiting_timeout", t.waitingTooLong)

  // 1. account slot; `exclude` is only a preference (an account that failed this item may be the only one left)
  let slot = await deps.pickSlot(item.providerPref, { exclude: data.exclude })
  if (!slot && data.exclude?.length)
    slot = await deps.pickSlot(item.providerPref, {})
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
    onClaimed(item.id)
    provider = slot.account.provider

    const refs = await loadReferenceImages(item)
    if (!refs.ok)
      return failItem(
        item,
        refs.code,
        refs.code === "character_missing" ? t.characterMissing : t.sourceMissing
      )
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
      hasBackground: refs.hasBackground,
      products: refs.products,
    })
    await db
      .update(generationItems)
      .set({ promptFinal: built.prompt })
      .where(eq(generationItems.id, item.id))

    const images = await fitForGateway(
      built.imageRoles
        .map((role) => refs.images[role])
        .filter((img): img is GatewayImage => !!img),
      (msg) => ctx.log(`item ${item.id}: ${msg}`)
    )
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
      synthidRemoval: settings.synthidRemoval,
      // the whole item must end before the reaper deadline (claimed at `now`)
      synthidBudgetMs:
        STALE_AFTER_MS -
        (deps.now().getTime() - now.getTime()) -
        SYNTHID_SAFETY_MS,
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

    // files written for this tx; removed again when it rolls back (its asset rows never existed)
    const written: Asset[] = []
    const saveTracked = async (
      input: Parameters<typeof saveAsset>[0],
      tx: DbOrTx
    ): Promise<Asset> => {
      const a = await saveAsset(input, tx)
      written.push(a)
      return a
    }
    const finished = await withTx(async (tx) => {
      const owner = item.ownerId
      const raw = isStoredMime(generated.mime)
        ? await saveTracked(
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
        ? await saveTracked(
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
      const output = await saveTracked(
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
      const thumb = await saveTracked(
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
          synthidRemoved: processed.synthid.applied
            ? processed.synthid.removed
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
      // the item left "processing" meanwhile (reaper / another job): roll back the asset rows of this run
      if (updated.length === 0) throw new StateChangedError()
      await recomputeBatch(tx, item.batchId)
      return true
    }).catch(async (e: unknown) => {
      await removeFiles(written)
      if (e instanceof StateChangedError) return false
      throw e
    })
    if (!finished) return { itemId, result: "skipped", reason: "state_changed" }
    ctx.log(
      `item ${item.id} done in ${processed.timingsMs.total} ms pipeline (watermark ${processed.watermark.removed ? "removed" : "none"}, synthid ${processed.synthid.removed ? "removed" : processed.synthid.applied ? "attempted" : "off"})`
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
  // worker shutting down: give the item back, it runs again after the restart (not the item's fault)
  if (ctx.signal.aborted)
    return requeueItem(item, deps, data, 5, "aborted", { refundAttempt: true })

  const gw = asGatewayError(e)
  if (!gw) {
    ctx.log(`item ${item.id} failed: ${safeErrorForLog(e)}`)
    return failItem(item, "internal", t.internal)
  }
  ctx.log(`item ${item.id} gateway error ${gw.code} on account ${account.id}`)
  const exclude = [...new Set([...(data.exclude ?? []), account.id])].slice(-10)
  // ChatGPT: ONE gateway that picks the pool account itself - the row the app picked says nothing about which pool
  // account failed, so it is never marked; the gateway's own view is synced instead. Gemini: one instance per row.
  const pooled = account.provider === "chatgpt"
  switch (gw.code) {
    case "usage_limit": {
      const sec =
        gw.retryAfterSec && gw.retryAfterSec > 0
          ? gw.retryAfterSec
          : DEFAULT_LIMIT_COOLDOWN_SEC
      if (pooled) {
        deps.syncAccounts()
        if (isChatgptPoolExhausted(gw))
          await deps.coolDownProvider(
            "chatgpt",
            Math.min(sec, SHORT_COOLDOWN_SEC),
            gw.userMessage ?? tAi.errors.usage_limit
          )
      } else {
        await markAccount(account.id, "usage_limited", {
          limitedUntil: new Date(deps.now().getTime() + sec * 1000),
          lastError: gw.userMessage ?? null,
        })
      }
      return requeueItem(item, deps, { ...data, exclude }, 2, gw.code)
    }
    case "auth_failed":
      if (pooled) deps.syncAccounts()
      else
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
      // the gateway (one Gemini instance / the ChatGPT gateway) cannot be reached: pause it for a few minutes so
      // other items stop picking it, prefer another account for this one, and do not count the hop as an attempt
      if (pooled)
        await deps.coolDownProvider(
          "chatgpt",
          SHORT_COOLDOWN_SEC,
          tAi.errors.GATEWAY_UNAVAILABLE
        )
      else
        await coolDown(
          { ids: [account.id] },
          SHORT_COOLDOWN_SEC,
          tAi.errors.GATEWAY_UNAVAILABLE
        )
      return requeueItem(
        item,
        deps,
        { ...data, exclude },
        WAIT_GATEWAY_SEC,
        gw.code,
        {
          waiting: { code: WAITING_ACCOUNT, message: t.waitingGateway },
          refundAttempt: true,
        }
      )
    default:
      return failItem(item, "internal", t.internal)
  }
}

/** a final UPDATE found the item in another state: roll the run's rows back (files removed by the caller) */
class StateChangedError extends Error {
  constructor() {
    super("generation item changed state while it was being saved")
    this.name = "StateChangedError"
  }
}

/** Remove files whose asset rows were rolled back (best effort). */
async function removeFiles(written: readonly Asset[]): Promise<void> {
  await Promise.all(written.map((a) => removeAssetFile(a).catch(() => {})))
}

/** Every reference image under the gateway per-image byte limit (fit-bytes.ts); renamed .jpg when re-encoded. */
async function fitForGateway(
  images: GatewayImage[],
  log: (msg: string) => void
): Promise<GatewayImage[]> {
  const out: GatewayImage[] = []
  for (const img of images) {
    const fitted = await fitImageBytes(img)
    if (!fitted.changed) {
      out.push(img)
      continue
    }
    log(
      `reference ${img.fileName} ${img.buffer.length} B -> ${fitted.buffer.length} B (jpeg)`
    )
    out.push({
      buffer: fitted.buffer,
      mime: fitted.mime,
      fileName: `${(img.fileName ?? "image").replace(/\.[a-z0-9]+$/i, "")}.jpg`,
    })
  }
  return out
}
