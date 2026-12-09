// UGC reference images: highlight (red outline + 25% tint, outside darkened)
// and crop (mask bbox + 10% margin).
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { buildProductRefs, maskIsEmpty } from "./compose-refs"

const W = 400
const H = 300

async function product(): Promise<Buffer> {
  return sharp({
    create: {
      width: W,
      height: H,
      channels: 3,
      background: { r: 120, g: 200, b: 120 },
    },
  })
    .png()
    .toBuffer()
}

/** White rectangle [100,200) x [100,180) on black. */
async function rectMask(): Promise<Buffer> {
  const white = await sharp({
    create: { width: 100, height: 80, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer()
  return sharp({
    create: { width: W, height: H, channels: 3, background: "#000" },
  })
    .composite([{ input: white, left: 100, top: 100 }])
    .png()
    .toBuffer()
}

async function emptyMask(): Promise<Buffer> {
  return sharp({
    create: { width: W, height: H, channels: 3, background: "#000" },
  })
    .png()
    .toBuffer()
}

async function px(png: Buffer, x: number, y: number) {
  const { data, info } = await sharp(png)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const i = (y * info.width + x) * info.channels
  return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]
}

describe("maskIsEmpty", () => {
  it("detects empty and non-empty masks", async () => {
    expect(await maskIsEmpty(await emptyMask())).toBe(true)
    expect(await maskIsEmpty(await rectMask())).toBe(false)
  })
})

describe("buildProductRefs", () => {
  it("returns null without a mask or with an empty mask", async () => {
    expect(await buildProductRefs(await product())).toBeNull()
    expect(
      await buildProductRefs(await product(), await emptyMask())
    ).toBeNull()
  })

  it("highlight: tinted inside, red ring on the border, darker outside", async () => {
    const refs = await buildProductRefs(await product(), await rectMask())
    expect(refs).not.toBeNull()
    const meta = await sharp(refs!.highlight).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(["png", W, H])

    // Inside: 0.75 * 120 + 0.25 * 235 = 148.75 red, 0.75 * 200 + 0.25 * 28 = 157 green.
    const inside = await px(refs!.highlight, 150, 140)
    expect(inside[0]).toBeGreaterThan(140)
    expect(inside[0]).toBeLessThan(158)
    expect(inside[1]).toBeGreaterThan(150)
    expect(inside[1]).toBeLessThan(165)
    // Ring just outside the left edge.
    const ring = await px(refs!.highlight, 98, 140)
    expect(ring).toEqual([235, 28, 36])
    // Far outside: darkened.
    const outside = await px(refs!.highlight, 20, 20)
    expect(outside[1]).toBeLessThan(150)
    expect(outside[1]).toBeGreaterThan(110)

    expect(refs!.bbox).toEqual({ left: 100, top: 100, width: 100, height: 80 })
  })

  it("crop: bbox + 10% margin with original pixels", async () => {
    const refs = await buildProductRefs(await product(), await rectMask())
    const meta = await sharp(refs!.crop).metadata()
    expect([meta.width, meta.height]).toEqual([120, 96])
    expect(await px(refs!.crop, 5, 5)).toEqual([120, 200, 120])
  })

  it("resizes a mask of a different size to the product", async () => {
    const small = await sharp(await rectMask())
      .resize(200, 150)
      .png()
      .toBuffer()
    const refs = await buildProductRefs(await product(), small)
    expect(refs).not.toBeNull()
    expect(Math.abs(refs!.bbox.left - 100)).toBeLessThanOrEqual(2)
    expect(Math.abs(refs!.bbox.width - 100)).toBeLessThanOrEqual(4)
  })
})
