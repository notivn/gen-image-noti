// Real tests for the Gemini visible-watermark layer: product code path
// (removeGeminiWatermarks -> sharp -> worker thread -> vendor library), no mocks.
// Ported from giapducthang/topskill test/lib/watermark-remover.test.ts@b958cc7.
//
// The GROUND-TRUTH test stamps the watermark ourselves with the vendor's own
// embedded alpha map (watermarked = a*255 + (1-a)*original) at the position
// detectWatermarkConfig(1024, 1024) expects (logo 48, margins 32), then demands
// the original background back. It is the safety net when syncing upstream.
import { mkdtempSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

import sharp from "sharp"
import { afterEach, describe, expect, it } from "vitest"

import { embeddedAlphaMap, rgbaToPng, texturedRgba } from "./test-utils"
import { removeGeminiWatermarks, watermarkWorkerPath } from "./watermark"

const W = 1024
const H = 1024
const LOGO = 48
const MARGIN = 32
const WM_X = W - MARGIN - LOGO
const WM_Y = H - MARGIN - LOGO

function gradientBackground(width: number, height: number): Buffer {
  const raw = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      raw[i] = Math.round((x / (width - 1)) * 200) + 20
      raw[i + 1] = Math.round((y / (height - 1)) * 160) + 40
      raw[i + 2] = 120
      raw[i + 3] = 255
    }
  }
  return raw
}

function flatBackground(width: number, height: number): Buffer {
  const raw = Buffer.alloc(width * height * 4)
  for (let i = 0; i < raw.length; i += 4) {
    raw[i] = 200
    raw[i + 1] = 210
    raw[i + 2] = 220
    raw[i + 3] = 255
  }
  return raw
}

function stampWatermark(base: Buffer, alpha: Float32Array): Buffer {
  const out = Buffer.from(base)
  for (let row = 0; row < LOGO; row++) {
    for (let col = 0; col < LOGO; col++) {
      const a = alpha[row * LOGO + col] ?? 0
      if (a <= 0) continue
      const i = ((WM_Y + row) * W + (WM_X + col)) * 4
      for (let ch = 0; ch < 3; ch++) {
        const orig = out[i + ch] ?? 0
        out[i + ch] = Math.max(
          0,
          Math.min(255, Math.round(a * 255 + (1 - a) * orig))
        )
      }
    }
  }
  return out
}

const toPng = (raw: Buffer) => rgbaToPng(raw, W, H)

async function toRaw(png: Buffer): Promise<Buffer> {
  return sharp(png).ensureAlpha().raw().toBuffer()
}

/** Max / mean abs diff in the watermark area grown by 2 px. */
function regionDiff(a: Buffer, b: Buffer): { max: number; mean: number } {
  let max = 0
  let sum = 0
  let count = 0
  for (let row = -2; row < LOGO + 2; row++) {
    for (let col = -2; col < LOGO + 2; col++) {
      const i = ((WM_Y + row) * W + (WM_X + col)) * 4
      for (let ch = 0; ch < 3; ch++) {
        const d = Math.abs((a[i + ch] ?? 0) - (b[i + ch] ?? 0))
        if (d > max) max = d
        sum += d
        count++
      }
    }
  }
  return { max, mean: count === 0 ? 0 : sum / count }
}

describe("removeGeminiWatermarks", () => {
  const savedPath = process.env.WATERMARK_WORKER_PATH
  afterEach(() => {
    if (savedPath === undefined) delete process.env.WATERMARK_WORKER_PATH
    else process.env.WATERMARK_WORKER_PATH = savedPath
  })

  it("ground-truth: restores the background after we stamp the watermark", async () => {
    const alpha = await embeddedAlphaMap(LOGO)
    expect(alpha.length).toBe(LOGO * LOGO)

    const base = texturedRgba(W, H)
    const watermarked = stampWatermark(base, alpha)
    // The input must differ from the base, otherwise the test means nothing.
    expect(regionDiff(watermarked, base).max).toBeGreaterThan(20)

    const [outcome] = await removeGeminiWatermarks([await toPng(watermarked)])
    expect(outcome?.removed).toBe(true)
    expect(outcome?.tier).toBeTruthy()

    const diff = regionDiff(await toRaw(outcome!.buffer), base)
    // topskill measured max 3, mean 0.53 (rounding + clamping).
    expect(diff.max).toBeLessThanOrEqual(8)
    expect(diff.mean).toBeLessThan(2)
  }, 60_000)

  it("clean images (flat + textured) are untouched: SAME buffer back", async () => {
    const flat = await toPng(flatBackground(W, H))
    const noisy = await toPng(texturedRgba(W, H))
    const results = await removeGeminiWatermarks([flat, noisy])
    expect(results).toHaveLength(2)
    for (const r of results) expect(r.removed).toBe(false)
    expect(results[0]!.buffer.equals(flat)).toBe(true)
    expect(results[1]!.buffer.equals(noisy)).toBe(true)
  }, 60_000)

  it("fail-open: garbage input never throws and comes back as-is", async () => {
    const garbage = Buffer.from("not an image, just a string", "utf8")
    const empty = Buffer.alloc(0)
    const results = await removeGeminiWatermarks([garbage, empty])
    expect(results).toHaveLength(2)
    expect(results[0]!.buffer).toBe(garbage)
    expect(results[0]!.removed).toBe(false)
    expect(results[0]!.reason).toBeTruthy()
    expect(results[1]!.buffer).toBe(empty)
    expect(results[1]!.removed).toBe(false)
  }, 30_000)

  it("batch: same length and same order", async () => {
    const alpha = await embeddedAlphaMap(LOGO)
    const watermarked = await toPng(stampWatermark(texturedRgba(W, H), alpha))
    const clean = await toPng(flatBackground(W, H))
    const garbage = Buffer.from("junk", "utf8")
    const results = await removeGeminiWatermarks([clean, watermarked, garbage])
    expect(results.map((r) => r.removed)).toEqual([false, true, false])
    expect(results[0]!.buffer.equals(clean)).toBe(true)
    expect(results[1]!.buffer.equals(watermarked)).toBe(false)
    expect(results[2]!.buffer).toBe(garbage)
  }, 90_000)

  it("JPEG input (gemini_webapi =s2048-rj fallback) still gets cleaned", async () => {
    const alpha = await embeddedAlphaMap(LOGO)
    const base = gradientBackground(W, H)
    const jpeg = await sharp(stampWatermark(base, alpha), {
      raw: { width: W, height: H, channels: 4 },
    })
      .jpeg({ quality: 90 })
      .toBuffer()
    const before = regionDiff(await toRaw(jpeg), base)
    expect(before.max).toBeGreaterThan(20)

    const [outcome] = await removeGeminiWatermarks([jpeg])
    expect(outcome?.removed).toBe(true)
    const after = regionDiff(await toRaw(outcome!.buffer), base)
    expect(after.mean).toBeLessThan(4)
    expect(after.mean).toBeLessThan(before.mean / 4)
  }, 60_000)

  it("empty array returns empty array without spawning a worker", async () => {
    await expect(removeGeminiWatermarks([])).resolves.toEqual([])
  })

  it("does not corrupt other Buffers sharing the Node pool (owned transfer)", async () => {
    const neighbours = Array.from({ length: 64 }, (_, i) =>
      Buffer.from(`pool-neighbour-${i}`)
    )
    const snapshot = neighbours.map((b) => b.toString())
    const png = await rgbaToPng(flatBackground(64, 64), 64, 64)
    await removeGeminiWatermarks([png])
    expect(neighbours.map((b) => b.toString())).toEqual(snapshot)
  }, 30_000)

  it("fail-open when the worker file is missing", async () => {
    process.env.WATERMARK_WORKER_PATH = path.join(
      os.tmpdir(),
      "definitely-missing-watermark-worker.mjs"
    )
    const png = await toPng(flatBackground(W, H))
    const [outcome] = await removeGeminiWatermarks([png])
    expect(outcome?.buffer).toBe(png)
    expect(outcome?.removed).toBe(false)
    expect(outcome?.reason).toBeTruthy()
  }, 30_000)

  it("fail-open on timeout, and the gate is not locked afterwards", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "wm-hang-"))
    const hang = path.join(dir, "hang-worker.mjs")
    writeFileSync(
      hang,
      'import { parentPort } from "node:worker_threads"\nparentPort.on("message", () => {})\n'
    )
    process.env.WATERMARK_WORKER_PATH = hang
    const png = await toPng(flatBackground(W, H))
    const [outcome] = await removeGeminiWatermarks([png], { timeoutMs: 300 })
    expect(outcome?.buffer).toBe(png)
    expect(outcome?.reason).toMatch(/timed out/)

    process.env.WATERMARK_WORKER_PATH = savedPath ?? ""
    if (!savedPath) delete process.env.WATERMARK_WORKER_PATH
    expect(watermarkWorkerPath()).toMatch(/watermark-worker\.mjs$/)
    const [next] = await removeGeminiWatermarks([png])
    expect(next?.removed).toBe(false)
    expect(next?.buffer).toBe(png)
  }, 60_000)
})
