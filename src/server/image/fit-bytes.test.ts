// fitImageBytes: images over the gateway per-image budget are re-encoded smaller; others pass untouched.
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { fitImageBytes } from "./fit-bytes"

async function noisyPng(w: number, h: number, alpha = false): Promise<Buffer> {
  const channels = alpha ? 4 : 3
  const raw = Buffer.alloc(w * h * channels)
  let seed = 7
  for (let i = 0; i < raw.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    raw[i] = alpha && i % 4 === 3 ? 200 : (seed >> 16) & 0xff
  }
  return sharp(raw, { raw: { width: w, height: h, channels } })
    .png()
    .toBuffer()
}

describe("fitImageBytes", () => {
  it("returns a small image untouched", async () => {
    const png = await noisyPng(64, 48)
    const out = await fitImageBytes({ buffer: png, mime: "image/png" })
    expect(out.changed).toBe(false)
    expect(out.buffer).toBe(png)
    expect(out.mime).toBe("image/png")
  })

  it("re-encodes a too large image as JPEG under the limit (alpha flattened)", async () => {
    const png = await noisyPng(1200, 900, true)
    const max = 150 * 1024
    expect(png.length).toBeGreaterThan(max)
    const out = await fitImageBytes({ buffer: png, mime: "image/png" }, max)
    expect(out.changed).toBe(true)
    expect(out.mime).toBe("image/jpeg")
    expect(out.buffer.length).toBeLessThanOrEqual(max)
    const meta = await sharp(out.buffer).metadata()
    expect(meta.format).toBe("jpeg")
    expect(meta.hasAlpha).toBe(false)
  })
})
