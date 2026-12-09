// Removes the VISIBLE Gemini sparkle watermark from generated images.
// Ported from giapducthang/topskill src/lib/watermark.ts@b958cc7.
//
// The real library lives in vendor/gemini-watermark-remover/ (MIT, pristine, see
// UPSTREAM.md there). sharp decodes/encodes on the main thread (native, async);
// the CPU-heavy reverse alpha blending runs in a worker thread
// (vendor/watermark-worker.mjs) loaded by FILESYSTEM PATH, never bundled.
//
// This only removes the visible overlay. It does not touch invisible
// watermarks (SynthID) and must never claim to.
//
// Philosophy: ABSOLUTE FAIL-OPEN. A generated image costs minutes and account
// quota; a cosmetic step must never swallow it. Any failure (worker cannot
// spawn, decode error, timeout, oversized image) returns the ORIGINAL buffer
// with a `reason`. This function never throws.
import path from "node:path"
import { Worker } from "node:worker_threads"

import sharp from "sharp"

export type WatermarkOutcome = {
  /** Processed image (PNG) or the very same input buffer when untouched. */
  buffer: Buffer
  /** Library `meta.applied === true`: the watermark was actually removed. */
  removed: boolean
  /** Library `decisionTier` when removed (stored as generation_items.watermark_tier). */
  tier?: string
  /** skipReason or error message. Informational only, never blocking. */
  reason?: string
}

export type RemoveWatermarkOptions = {
  /** Per-image timeout in ms (default 30s). Exposed for tests. */
  timeoutMs?: number
}

/** Pixel ceiling: above this we skip (a clean 4K image already costs ~5s CPU). */
export const MAX_PIXELS = 40_000_000

/** Timeout for ONE image; exceeding it fails open for that image. */
export const PER_IMAGE_TIMEOUT_MS = 30_000

/**
 * Worker path resolved from `process.cwd()` (repo root in dev, /app in the
 * container where vendor/ is copied next to dist/). Override with
 * WATERMARK_WORKER_PATH for tests or unusual layouts.
 */
export function watermarkWorkerPath(): string {
  const override = process.env.WATERMARK_WORKER_PATH
  if (override && override.trim() !== "") return override
  // turbopackIgnore: without it Turbopack traces process.cwd() and tries to bundle the whole repo (500 on pages
  // whose server actions import the pipeline)
  return path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    "vendor",
    "watermark-worker.mjs"
  )
}

type WorkerOk = {
  id: number
  ok: true
  width: number
  height: number
  buffer: ArrayBuffer
  applied: boolean
  skipReason: string | null
  decisionTier: string | null
}
type WorkerErr = { id: number; ok: false; error: string }
type WorkerReply = WorkerOk | WorkerErr

type PendingSlot = {
  settle: (reply: WorkerReply) => void
  fail: (err: Error) => void
}

/** Wraps one worker as an id-based request/response queue for a whole batch. */
class WatermarkWorker {
  private readonly worker: Worker
  private readonly pending = new Map<number, PendingSlot>()
  private nextId = 1
  private dead: Error | null = null

  constructor(private readonly timeoutMs: number) {
    this.worker = new Worker(watermarkWorkerPath())
    this.worker.on("message", (reply: WorkerReply) => {
      const slot = this.pending.get(reply.id)
      if (!slot) return
      this.pending.delete(reply.id)
      slot.settle(reply)
    })
    this.worker.on("error", (err: Error) => this.killAll(err))
    this.worker.on("exit", (code: number) => {
      if (this.pending.size > 0) {
        this.killAll(new Error(`worker exited early with code ${code}`))
      }
    })
    // The worker must not keep the main process alive.
    this.worker.unref()
  }

  private killAll(err: Error) {
    this.dead = err
    for (const slot of this.pending.values()) slot.fail(err)
    this.pending.clear()
  }

  run(
    width: number,
    height: number,
    buffer: ArrayBuffer
  ): Promise<WorkerReply> {
    if (this.dead) return Promise.reject(this.dead)
    const id = this.nextId++
    return new Promise<WorkerReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(new Error(`timed out after ${this.timeoutMs}ms`))
        }
      }, this.timeoutMs)
      timer.unref()

      this.pending.set(id, {
        settle: (reply) => {
          clearTimeout(timer)
          resolve(reply)
        },
        fail: (err) => {
          clearTimeout(timer)
          reject(err)
        },
      })

      try {
        this.worker.postMessage({ id, width, height, buffer }, [buffer])
      } catch (err) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }

  async close(): Promise<void> {
    try {
      await this.worker.terminate()
    } catch {
      // Nothing more to do if terminate fails.
    }
  }
}

function skip(buffer: Buffer, reason: string): WatermarkOutcome {
  return { buffer, removed: false, reason }
}

/**
 * PROCESS-WIDE SERIAL GATE: only one batch runs at a time. The pg-boss worker
 * runs several jobs concurrently; without the gate N threads would fight for
 * CPU. Chained promises: the next link runs whether the previous one resolved
 * or rejected, so one failing batch never locks the queue.
 */
let gate: Promise<unknown> = Promise.resolve()

function withGate<T>(fn: () => Promise<T>): Promise<T> {
  const run = gate.then(fn, fn)
  gate = run.catch(() => undefined)
  return run
}

/**
 * Process a batch. Returns an array of the SAME LENGTH and ORDER as the input.
 * One worker per batch, sequential inside, terminated in `finally`.
 */
export async function removeGeminiWatermarks(
  buffers: Buffer[],
  options: RemoveWatermarkOptions = {}
): Promise<WatermarkOutcome[]> {
  if (buffers.length === 0) return []
  const timeoutMs = options.timeoutMs ?? PER_IMAGE_TIMEOUT_MS
  return withGate(() => runBatch(buffers, timeoutMs))
}

async function runBatch(
  buffers: Buffer[],
  timeoutMs: number
): Promise<WatermarkOutcome[]> {
  let worker: WatermarkWorker
  try {
    worker = new WatermarkWorker(timeoutMs)
  } catch (err) {
    console.warn("[watermark] cannot create worker:", err)
    return buffers.map((buf) => skip(buf, "cannot create watermark worker"))
  }

  const results: WatermarkOutcome[] = []
  try {
    for (const original of buffers) {
      results.push(await processOne(worker, original))
    }
  } catch (err) {
    // Unreachable (processOne swallows its errors) but fail-open is absolute:
    // always return the right number of items in the right order.
    console.warn("[watermark] unexpected error, keeping originals:", err)
    for (let i = results.length; i < buffers.length; i++) {
      const buf = buffers[i]
      if (buf) results.push(skip(buf, "unexpected watermark error"))
    }
  } finally {
    await worker.close()
  }
  return results
}

async function processOne(
  worker: WatermarkWorker,
  original: Buffer
): Promise<WatermarkOutcome> {
  let width = 0
  let height = 0
  let raw: Buffer

  // 1) Decode to raw RGBA with sharp (native + async). The pixel ceiling is
  // checked from the header first so huge images are never decoded.
  try {
    const meta = await sharp(original, { limitInputPixels: false }).metadata()
    if ((meta.width ?? 0) * (meta.height ?? 0) > MAX_PIXELS) {
      return skip(
        original,
        `image too large (${meta.width}x${meta.height}), watermark step skipped`
      )
    }
    const decoded = await sharp(original, { limitInputPixels: MAX_PIXELS })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    width = decoded.info.width
    height = decoded.info.height
    raw = decoded.data
  } catch (err) {
    console.warn("[watermark] cannot decode image, keeping original:", err)
    return skip(original, "cannot decode image")
  }

  if (width <= 0 || height <= 0 || raw.length !== width * height * 4) {
    return skip(original, "invalid image data")
  }
  if (width * height > MAX_PIXELS) {
    return skip(
      original,
      `image too large (${width}x${height}), watermark step skipped`
    )
  }

  // 2) Hand over to the worker.
  //
  // MUST copy into a NEW ArrayBuffer before transferring: Node Buffers live on
  // a shared POOL; transferring `raw.buffer` would detach the whole pool and
  // corrupt unrelated Buffers.
  const owned = new ArrayBuffer(raw.length)
  new Uint8ClampedArray(owned).set(raw)

  let reply: WorkerReply
  try {
    reply = await worker.run(width, height, owned)
  } catch (err) {
    console.warn("[watermark] worker failed, keeping original:", err)
    return skip(original, err instanceof Error ? err.message : String(err))
  }

  if (!reply.ok) {
    console.warn("[watermark] library error, keeping original:", reply.error)
    return skip(original, reply.error)
  }

  // 3) Untouched: return the ORIGINAL bytes (no pointless re-encode).
  if (!reply.applied) {
    return {
      buffer: original,
      removed: false,
      reason: reply.skipReason ?? undefined,
    }
  }

  // 4) Re-encode losslessly as PNG (pixels were just modified).
  try {
    const png = await sharp(Buffer.from(reply.buffer), {
      raw: { width: reply.width, height: reply.height, channels: 4 },
    })
      .png()
      .toBuffer()
    return {
      buffer: png,
      removed: true,
      tier: reply.decisionTier ?? undefined,
    }
  } catch (err) {
    console.warn("[watermark] cannot re-encode image, keeping original:", err)
    return skip(original, "cannot re-encode image after watermark removal")
  }
}
