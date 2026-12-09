// Fake renders (GATEWAY_FAKE): deterministic, right size, and the Gemini
// variant carries a watermark the real remover detects and removes.
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { renderFakeImage } from "./fake-render"
import { removeGeminiWatermarks } from "./watermark"

describe("renderFakeImage", () => {
  it("is deterministic and has the requested size", async () => {
    const input = {
      prompt: "Nguoi mau cam chai serum <ngoai troi> & cuoi",
      provider: "chatgpt" as const,
      width: 640,
      height: 800,
      seed: 3,
    }
    const a = await renderFakeImage(input)
    const b = await renderFakeImage(input)
    expect(a.equals(b)).toBe(true)
    const meta = await sharp(a).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 640, 800])
    const other = await renderFakeImage({ ...input, seed: 4 })
    expect(other.equals(a)).toBe(false)
  })

  it("chatgpt variant has no watermark to remove", async () => {
    const png = await renderFakeImage({
      prompt: "clean",
      provider: "chatgpt",
      width: 1024,
      height: 1024,
      seed: 1,
    })
    const [outcome] = await removeGeminiWatermarks([png])
    expect(outcome?.removed).toBe(false)
  }, 60_000)

  for (const [w, h] of [
    [1024, 1024],
    [896, 1152],
    [2048, 2048],
  ] as const) {
    it(`gemini ${w}x${h}: removeGeminiWatermarks reports removed=true`, async () => {
      const png = await renderFakeImage({
        prompt: "san pham tren ban go",
        provider: "gemini",
        width: w,
        height: h,
        seed: 11,
      })
      const [outcome] = await removeGeminiWatermarks([png])
      expect(outcome?.removed).toBe(true)
      expect(outcome?.tier).toBeTruthy()
    }, 60_000)
  }
})
