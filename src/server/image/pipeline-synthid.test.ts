// Pipeline integration of the SynthID step (gateway mocked): its output replaces the master only when it decodes,
// the stored size follows the returned image, and the budget is passed through.
import sharp from "sharp"
import { beforeEach, describe, expect, it, vi } from "vitest"

const synthid = vi.hoisted(() => ({ remove: vi.fn() }))
vi.mock("./synthid-removal", () => ({ removeSynthId: synthid.remove }))

import { processGeneratedImage, type ProcessInput } from "./pipeline"
import { rgbaToPng, texturedRgba } from "./test-utils"

const exif = {
  devices: ["iPhone 15"],
  daysBack: 30,
  seed: 7,
  sequence: 0,
  now: new Date(Date.UTC(2026, 11, 9, 5, 0, 0)),
  timeZone: "Asia/Ho_Chi_Minh",
}

async function input(over: Partial<ProcessInput> = {}): Promise<ProcessInput> {
  return {
    raw: await rgbaToPng(texturedRgba(320, 240), 320, 240),
    provider: "gemini",
    watermarkRemoval: false,
    synthidRemoval: true,
    exif,
    ...over,
  }
}

beforeEach(() => synthid.remove.mockReset())

describe("processGeneratedImage + SynthID", () => {
  it("uses the regenerated image as the new master, with its real size", async () => {
    const regenerated = await rgbaToPng(texturedRgba(336, 248), 336, 248)
    synthid.remove.mockResolvedValue({
      buffer: regenerated,
      removed: true,
      elapsedMs: 5,
    })
    const out = await processGeneratedImage(
      await input({ synthidBudgetMs: 90_000 })
    )
    expect(synthid.remove.mock.calls[0]?.[1]).toEqual({ budgetMs: 90_000 })
    expect(out.synthid).toEqual({ applied: true, removed: true })
    expect([out.master.width, out.master.height]).toEqual([336, 248])
    const meta = await sharp(out.jpg.buffer).metadata()
    expect([meta.width, meta.height]).toEqual([336, 248])
  })

  it("undecodable gateway output keeps the original master (image not lost)", async () => {
    synthid.remove.mockResolvedValue({
      buffer: Buffer.alloc(200, 7),
      removed: true,
      elapsedMs: 5,
    })
    const out = await processGeneratedImage(await input())
    expect(out.synthid).toEqual({
      applied: true,
      removed: false,
      reason: "gateway output cannot be decoded",
    })
    expect([out.master.width, out.master.height]).toEqual([320, 240])
    expect((await sharp(out.jpg.buffer).metadata()).format).toBe("jpeg")
  })

  it("a skipped step keeps the master and reports why", async () => {
    synthid.remove.mockImplementation(async (png: Buffer) => ({
      buffer: png,
      removed: false,
      reason: "gpu queue busy",
      elapsedMs: 1,
    }))
    const out = await processGeneratedImage(await input())
    expect(out.synthid).toEqual({
      applied: true,
      removed: false,
      reason: "gpu queue busy",
    })
  })

  it("off: never called", async () => {
    const out = await processGeneratedImage(
      await input({ synthidRemoval: false })
    )
    expect(synthid.remove).not.toHaveBeenCalled()
    expect(out.synthid).toEqual({ applied: false, removed: false })
  })
})
