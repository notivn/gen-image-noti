// Upload sanitizing: real format sniffing, metadata stripping (customer GPS),
// auto-rotate, downscale, alpha handling, masks.
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import {
  injectJpegSegments,
  jpegHeaderText,
  providerJpegSegments,
} from "./test-utils"
import { canDecodeHeic, sanitizeMask, sanitizeUpload } from "./upload"

async function photo(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: "#5a8f3c" },
  })
    .jpeg({ quality: 90 })
    .toBuffer()
}

describe("sanitizeUpload", () => {
  it("JPEG with EXIF/XMP/C2PA -> clean JPEG of the same size", async () => {
    const dirty = injectJpegSegments(
      await photo(800, 600),
      providerJpegSegments()
    )
    const out = await sanitizeUpload(dirty)
    expect(out.mime).toBe("image/jpeg")
    expect(out.ext).toBe("jpg")
    expect([out.width, out.height]).toEqual([800, 600])
    const meta = await sharp(out.buffer).metadata()
    expect(meta.exif).toBeUndefined()
    expect(meta.xmp).toBeUndefined()
    expect(meta.iptc).toBeUndefined()
    const header = jpegHeaderText(out.buffer)
    for (const t of ["Exif", "c2pa", "jumb", "Gemini", "Google"])
      expect(header).not.toContain(t)
  })

  it("applies EXIF orientation then drops it", async () => {
    // 200x100 stored with orientation 6 (rotate 90 CW) -> displayed 100x200.
    const rotated = await sharp({
      create: { width: 200, height: 100, channels: 3, background: "#123456" },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const out = await sanitizeUpload(rotated)
    expect([out.width, out.height]).toEqual([100, 200])
    const meta = await sharp(out.buffer).metadata()
    expect(meta.orientation).toBeUndefined()
  })

  it("downscales the longest edge to maxEdge", async () => {
    const out = await sanitizeUpload(await photo(5000, 2500), { maxEdge: 4096 })
    expect([out.width, out.height]).toEqual([4096, 2048])
  })

  it("keeps PNG when alpha is really used, JPEG otherwise", async () => {
    const transparent = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer()
    const t = await sanitizeUpload(transparent)
    expect(t.mime).toBe("image/png")
    const opaque = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 4,
        background: { r: 10, g: 20, b: 30, alpha: 1 },
      },
    })
      .png()
      .toBuffer()
    expect((await sanitizeUpload(opaque)).mime).toBe("image/jpeg")
    const webp = await sharp({
      create: { width: 64, height: 64, channels: 3, background: "#fff" },
    })
      .webp()
      .toBuffer()
    expect((await sanitizeUpload(webp)).mime).toBe("image/jpeg")
  })

  it("typed errors: unsupported_format, too_large", async () => {
    await expect(
      sanitizeUpload(Buffer.from("<html>not an image</html>"))
    ).rejects.toMatchObject({
      name: "UploadError",
      code: "unsupported_format",
    })
    const gif = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#fff" },
    })
      .gif()
      .toBuffer()
    await expect(sanitizeUpload(gif)).rejects.toMatchObject({
      code: "unsupported_format",
    })
    await expect(
      sanitizeUpload(await photo(64, 64), { maxBytes: 10 })
    ).rejects.toMatchObject({
      code: "too_large",
    })
  })

  it("reports whether HEIC can be decoded on this build", () => {
    expect(typeof canDecodeHeic()).toBe("boolean")
  })
})

describe("sanitizeMask", () => {
  it("opaque black/white mask -> 1-channel PNG of the requested size", async () => {
    const mask = await sharp({
      create: { width: 50, height: 40, channels: 3, background: "#000" },
    })
      .composite([
        {
          input: await sharp({
            create: { width: 20, height: 20, channels: 3, background: "#fff" },
          })
            .png()
            .toBuffer(),
          left: 10,
          top: 10,
        },
      ])
      .png()
      .toBuffer()
    const out = await sanitizeMask(mask, 100, 80)
    const meta = await sharp(out).metadata()
    expect([meta.width, meta.height, meta.channels]).toEqual([100, 80, 1])
    const { data } = await sharp(out)
      .extractChannel(0)
      .raw()
      .toBuffer({ resolveWithObject: true })
    expect(data[40 * 100 + 40]).toBe(255) // inside the scaled square
    expect(data[5 * 100 + 5]).toBe(0)
    expect(new Set(data)).toEqual(new Set([0, 255]))
  })

  it("transparent canvas with colored strokes uses the alpha channel", async () => {
    const stroke = await sharp({
      create: {
        width: 10,
        height: 10,
        channels: 4,
        background: { r: 30, g: 60, b: 200, alpha: 1 },
      },
    })
      .png()
      .toBuffer()
    const mask = await sharp({
      create: {
        width: 40,
        height: 40,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: stroke, left: 15, top: 15 }])
      .png()
      .toBuffer()
    const out = await sanitizeMask(mask, 40, 40)
    const { data } = await sharp(out)
      .extractChannel(0)
      .raw()
      .toBuffer({ resolveWithObject: true })
    expect(data[20 * 40 + 20]).toBe(255)
    expect(data[0]).toBe(0)
  })

  it("rejects junk", async () => {
    await expect(sanitizeMask(Buffer.from("x"), 10, 10)).rejects.toMatchObject({
      code: "invalid_image",
    })
    await expect(sanitizeMask(Buffer.from("x"), 0, 10)).rejects.toMatchObject({
      code: "invalid_image",
    })
  })
})
