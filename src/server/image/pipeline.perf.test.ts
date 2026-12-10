// Benchmark: full pipeline for one 2048x2048 Gemini image (watermark removal +
// master + logo + JPEG + EXIF + thumb + verify). Logs the numbers; the bound is
// generous so CI on slow machines does not flake.
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { DEFAULT_LOGO_PLACEMENT } from "@/lib/logo-grid"

import { renderFakeImage } from "./fake-render"
import { processGeneratedImage } from "./pipeline"

describe("pipeline benchmark", () => {
  it("2048x2048 gemini image end to end", async () => {
    const raw = await renderFakeImage({
      prompt: "benchmark 2048",
      provider: "gemini",
      width: 2048,
      height: 2048,
      seed: 2048,
    })
    const logo = await sharp({
      create: {
        width: 300,
        height: 120,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
    })
      .png()
      .toBuffer()

    const runs = []
    for (let i = 0; i < 2; i++) {
      const out = await processGeneratedImage({
        raw,
        provider: "gemini",
        watermarkRemoval: true,
        synthidRemoval: false,
        logo: {
          png: logo,
          placement: { ...DEFAULT_LOGO_PLACEMENT, opacity: 0.6 },
        },
        exif: { daysBack: 30, seed: 1, sequence: i },
      })
      expect(out.watermark.removed).toBe(true)
      runs.push(out.timingsMs)
    }
    console.info(
      "[bench] 2048x2048 gemini pipeline timings (ms):",
      JSON.stringify(runs)
    )
    expect(runs[1]!.total).toBeLessThan(60_000)
  }, 180_000)
})
