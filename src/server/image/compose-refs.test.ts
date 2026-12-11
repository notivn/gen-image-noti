// UGC reference images: highlight (red outline, object pixels untouched,
// outside darkened), crop (mask bbox + 10% margin) and focus (highlight cut
// around the object, one per product when a batch has several).
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { buildProductRefs, maskIsEmpty, REF_MAX_EDGE } from "./compose-refs"
import { GATEWAY_IMAGE_MAX_BYTES } from "./fit-bytes"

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

/** JPEG q90 4:4:4: each channel within `tol` of the expected value */
function near(actual: number[], expected: number[], tol = 6) {
  expect(actual).toHaveLength(expected.length)
  actual.forEach((v, i) =>
    expect(Math.abs(v - (expected[i] ?? 0))).toBeLessThanOrEqual(tol)
  )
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

  it("highlight: original colors inside, red ring on the border, darker outside", async () => {
    const refs = await buildProductRefs(await product(), await rectMask())
    expect(refs).not.toBeNull()
    const meta = await sharp(refs!.highlight).metadata()
    expect(refs!.mime).toBe("image/jpeg")
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", W, H])

    // Inside: the product's own color, never tinted (color fidelity).
    near(await px(refs!.highlight, 150, 140), [120, 200, 120])
    // Ring just outside the left edge.
    const ring = await px(refs!.highlight, 98, 140)
    near(ring, [235, 28, 36], 10)
    // Far outside: darkened.
    const outside = await px(refs!.highlight, 20, 20)
    expect(outside[1]).toBeLessThan(150)
    expect(outside[1]).toBeGreaterThan(110)

    expect(refs!.bbox).toEqual({ left: 100, top: 100, width: 100, height: 80 })
  })

  it("crop: bbox + 10% margin with original pixels", async () => {
    const refs = await buildProductRefs(await product(), await rectMask())
    const meta = await sharp(refs!.crop).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 120, 96])
    near(await px(refs!.crop, 5, 5), [120, 200, 120])
  })

  it("focus (several products): the highlight cut to bbox + 25% margin, outline and darkening kept", async () => {
    const refs = await buildProductRefs(await product(), await rectMask())
    const meta = await sharp(refs!.focus).metadata()
    // bbox 100x80 at (100,100) + 25 / 20 px on each side
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 150, 120])
    near(await px(refs!.focus, 75, 60), [120, 200, 120])
    near(await px(refs!.focus, 23, 60), [235, 28, 36], 10)
    expect((await px(refs!.focus, 2, 2))[1]).toBeLessThan(150)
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

describe("buildProductRefs size (phone photo)", () => {
  it("a noisy 4032x3024 photo gives JPEG refs capped at REF_MAX_EDGE and far under the gateway limit", async () => {
    const w = 4032
    const h = 3024
    // sensor-like noise defeats compression: the old full-resolution PNG of this was > 10 MB
    const raw = Buffer.alloc(w * h * 3)
    let seed = 1
    for (let i = 0; i < raw.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      raw[i] = 90 + ((seed >> 16) % 80)
    }
    const photo = await sharp(raw, {
      raw: { width: w, height: h, channels: 3 },
    })
      .jpeg({ quality: 92 })
      .toBuffer()
    const mask = await sharp({
      create: { width: w, height: h, channels: 3, background: "#000" },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: Math.round(w * 0.6),
              height: Math.round(h * 0.6),
              channels: 3,
              background: "#fff",
            },
          })
            .png()
            .toBuffer(),
          left: Math.round(w * 0.2),
          top: Math.round(h * 0.2),
        },
      ])
      .png()
      .toBuffer()
    const refs = await buildProductRefs(photo, mask)
    expect(refs).not.toBeNull()
    for (const buf of [refs!.highlight, refs!.crop]) {
      const meta = await sharp(buf).metadata()
      expect(meta.format).toBe("jpeg")
      expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(
        REF_MAX_EDGE
      )
      expect(buf.length).toBeLessThan(GATEWAY_IMAGE_MAX_BYTES)
    }
    const hl = await sharp(refs!.highlight).metadata()
    expect([hl.width, hl.height]).toEqual([2048, 1536])
  }, 60_000)
})
