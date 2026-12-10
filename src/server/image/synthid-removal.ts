// Removes invisible watermarks (SynthID, DWT-DCT) via the raiw-gateway (remove-ai-watermarks, Apache-2.0, diffusion
// regeneration). Only on images this project generated.
//
// Fail-open like watermark.ts: a cosmetic step must NEVER swallow a generated image that cost minutes and account
// quota. Any failure (fake mode, gateway down, no GPU, timeout, not an image) returns the ORIGINAL buffer with a
// `reason`. Never throws.
//
// The gateway runs ONE image at a time on the GPU while the worker runs several items at once, so calls are
// serialised here (one per process) and each gets a time budget that includes its wait in this queue (the item must
// be done before the reaper treats it as abandoned). A Python thread cannot be stopped: after a call fails or times
// out the gateway may still be busy with it, so the turn is handed on only once /health reports idle.
import { isGatewayFake } from "@/server/env"
import { isRaiwBusy, removeInvisibleWatermark } from "@/server/gateways/raiw"

export type SynthIdOutcome = {
  buffer: Buffer
  removed: boolean
  reason?: string
  elapsedMs: number
}

export type SynthIdRemovalOptions = {
  /** total time this step may take, queue wait included (default DEFAULT_BUDGET_MS) */
  budgetMs?: number
}

export const DEFAULT_BUDGET_MS = 5 * 60_000
/** below this a diffusion pass is not worth starting */
export const MIN_RUN_MS = 20_000
/** a given-up call may keep the GPU this long before the queue stops waiting for it */
const DRAIN_MAX_MS = 10 * 60_000
const DRAIN_POLL_MS = 5_000

let turnTaken = false
const waiters: ((granted: boolean) => void)[] = []

/** Wait for the single gateway turn; false when it did not come within `timeoutMs`. */
function acquireTurn(timeoutMs: number): Promise<boolean> {
  if (!turnTaken) {
    turnTaken = true
    return Promise.resolve(true)
  }
  if (timeoutMs <= 0) return Promise.resolve(false)
  return new Promise((resolve) => {
    const waiter = (granted: boolean) => {
      clearTimeout(timer)
      resolve(granted)
    }
    const timer = setTimeout(() => {
      const i = waiters.indexOf(waiter)
      if (i >= 0) waiters.splice(i, 1)
      resolve(false)
    }, timeoutMs)
    waiters.push(waiter)
  })
}

function releaseTurn(): void {
  const next = waiters.shift()
  if (next) next(true)
  else turnTaken = false
}

async function releaseWhenIdle(): Promise<void> {
  const until = Date.now() + DRAIN_MAX_MS
  try {
    while (Date.now() < until && (await isRaiwBusy()))
      await new Promise((r) => setTimeout(r, DRAIN_POLL_MS))
  } finally {
    releaseTurn()
  }
}

function elapsed(start: number): number {
  return Math.round(performance.now() - start)
}

export async function removeSynthId(
  png: Buffer,
  options: SynthIdRemovalOptions = {}
): Promise<SynthIdOutcome> {
  const start = performance.now()
  const skip = (reason: string): SynthIdOutcome => ({
    buffer: png,
    removed: false,
    reason,
    elapsedMs: elapsed(start),
  })

  if (isGatewayFake()) return skip("fake mode")
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS
  if (budgetMs < MIN_RUN_MS) return skip("no time left")

  const deadline = start + budgetMs
  if (!(await acquireTurn(budgetMs - MIN_RUN_MS))) return skip("gpu queue busy")
  const remaining = deadline - performance.now()
  if (remaining < MIN_RUN_MS) {
    releaseTurn()
    return skip("no time left")
  }

  const res = await removeInvisibleWatermark(png, {
    timeoutMs: Math.floor(remaining),
  })
  if (!res.ok) {
    void releaseWhenIdle()
    console.warn("[synthid] keeping original:", res.reason)
    return skip(res.reason)
  }
  releaseTurn()
  return { buffer: res.buffer, removed: true, elapsedMs: elapsed(start) }
}
