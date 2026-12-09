// Logo uploads: transparent edges trimmed, alpha kept, SVG rasterized, unsafe SVG / empty / non-image rejected, and
// the logo preview composites at the same rect as computeLogoRect.
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { computeLogoRect } from "@/lib/logo-grid"

import {
  isSafeSvg,
  LogoUploadError,
  opaqueBounds,
  prepareLogoUpload,
} from "./logo-asset"
import { logoSampleSvg, renderLogoPreview } from "./logo-preview"

/** 300x200 transparent PNG with an opaque red 100x40 box at (50, 80). */
async function paddedLogo(): Promise<Buffer> {
  const box = await sharp({
    create: {
      width: 100,
      height: 40,
      channels: 4,
      background: { r: 220, g: 30, b: 40, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
  return sharp({
    create: {
      width: 300,
      height: 200,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: box, left: 50, top: 80 }])
    .png()
    .toBuffer()
}

describe("opaqueBounds", () => {
  it("finds the box of non-transparent pixels, null when fully transparent", () => {
    const w = 4
    const h = 3
    const data = Buffer.alloc(w * h * 4)
    expect(opaqueBounds(data, w, h)).toBeNull()
    data[(1 * w + 2) * 4 + 3] = 255
    data[(2 * w + 1) * 4 + 3] = 200
    expect(opaqueBounds(data, w, h)).toEqual({
      left: 1,
      top: 1,
      width: 2,
      height: 2,
    })
  })
})

describe("isSafeSvg", () => {
  it("allows plain shapes, fragments and inline images", () => {
    expect(
      isSafeSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'
      )
    ).toBe(true)
    expect(
      isSafeSvg(
        '<svg><use href="#a"/><image href="data:image/png;base64,AAAA"/></svg>'
      )
    ).toBe(true)
    expect(isSafeSvg('<svg><rect fill="url(#g)"/></svg>')).toBe(true)
  })
  it("rejects scripts, external references, entities and event handlers", () => {
    expect(isSafeSvg("<svg><script>alert(1)</script></svg>")).toBe(false)
    expect(isSafeSvg('<svg><image href="file:///etc/passwd"/></svg>')).toBe(
      false
    )
    expect(
      isSafeSvg('<svg><image xlink:href="https://evil.test/a.png"/></svg>')
    ).toBe(false)
    expect(
      isSafeSvg(
        '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg/>'
      )
    ).toBe(false)
    expect(isSafeSvg('<svg onload="alert(1)"/>')).toBe(false)
    expect(
      isSafeSvg('<svg><rect style="fill:url(https://evil.test/x)"/></svg>')
    ).toBe(false)
  })
})

describe("prepareLogoUpload", () => {
  it("trims transparent edges and keeps alpha (PNG out)", async () => {
    const out = await prepareLogoUpload(await paddedLogo())
    expect(out).toMatchObject({
      mime: "image/png",
      width: 100,
      height: 40,
      trimmed: true,
    })
    const meta = await sharp(out.buffer).metadata()
    expect(meta.format).toBe("png")
    expect(meta.hasAlpha).toBe(true)
    expect([meta.width, meta.height]).toEqual([100, 40])
  })

  it("rasterizes a safe SVG with a transparent background", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><circle cx="30" cy="30" r="20" fill="#ed3c47"/></svg>'
    )
    const out = await prepareLogoUpload(svg)
    // the circle only: 40x60 viewBox units cropped to ~40x40, rendered bigger than the 72dpi size
    expect(out.trimmed).toBe(true)
    expect(Math.abs(out.width - out.height)).toBeLessThanOrEqual(2)
    expect(out.width).toBeGreaterThan(200)
    const { data, info } = await sharp(out.buffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    // corner of the bounding box of a circle is transparent
    expect(data[3]).toBeLessThan(10)
    expect(info.channels).toBe(4)
  })

  it("rejects unsafe SVG, fully transparent images and non-images with a code", async () => {
    const bad = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://x.test/a.png"/></svg>'
    )
    await expect(prepareLogoUpload(bad)).rejects.toMatchObject({
      code: "unsafe_svg",
    })
    const empty = await sharp({
      create: {
        width: 20,
        height: 20,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer()
    await expect(prepareLogoUpload(empty)).rejects.toMatchObject({
      code: "empty_logo",
    })
    await expect(
      prepareLogoUpload(Buffer.from("hello world"))
    ).rejects.toBeInstanceOf(LogoUploadError)
  })
})

describe("renderLogoPreview", () => {
  it("puts the logo exactly at computeLogoRect on the sample (same math as the export)", async () => {
    const logo = (await prepareLogoUpload(await paddedLogo())).buffer
    const sample = logoSampleSvg("1:1")
    const placement = { row: 5, col: 0, opacity: 1, scale: 0.8, padding: 0.1 }
    const out = await renderLogoPreview({
      base: Buffer.from(sample.svg),
      logo,
      placement,
      maxEdge: 4096,
    })
    expect([out.baseWidth, out.baseHeight]).toEqual([
      sample.width,
      sample.height,
    ])
    expect([out.width, out.height]).toEqual([sample.width, sample.height])
    const rect = computeLogoRect(sample.width, sample.height, {
      row: 5,
      col: 0,
      scale: 0.8,
      padding: 0.1,
      logoW: 100,
      logoH: 40,
    })
    const { data, info } = await sharp(out.buffer)
      .raw()
      .toBuffer({ resolveWithObject: true })
    const px = (x: number, y: number) => {
      const i = (y * info.width + x) * info.channels
      return [data[i]!, data[i + 1]!, data[i + 2]!]
    }
    const [r, g, b] = px(
      rect.left + Math.floor(rect.width / 2),
      rect.top + Math.floor(rect.height / 2)
    )
    expect(r).toBeGreaterThan(180)
    expect(g).toBeLessThan(80)
    expect(b).toBeLessThan(90)
    // just outside the rect (above it) is the sample background, not the logo red
    const [r2, g2] = px(
      rect.left + Math.floor(rect.width / 2),
      Math.max(0, rect.top - 6)
    )
    expect(r2 - g2).toBeLessThan(100)
  })

  it("scales the display copy down to maxEdge", async () => {
    const logo = (await prepareLogoUpload(await paddedLogo())).buffer
    const sample = logoSampleSvg("9:16")
    const out = await renderLogoPreview({
      base: Buffer.from(sample.svg),
      logo,
      placement: { row: 0, col: 5, opacity: 0.5, scale: 0.5, padding: 0 },
      maxEdge: 800,
    })
    expect(Math.max(out.width, out.height)).toBe(800)
    expect(out.baseHeight).toBe(sample.height)
  })
})

describe("isSafeSvg - encoded references", () => {
  it("từ chối tham chiếu ký tự, @import và xml-stylesheet", () => {
    const wrap = (inner: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`
    expect(
      isSafeSvg(wrap(`<rect style="fill:u&#114;l(file:///etc/passwd)"/>`))
    ).toBe(false)
    expect(
      isSafeSvg(wrap(`<style>@import "https://evil.test/x.css";</style>`))
    ).toBe(false)
    expect(
      isSafeSvg(
        `<?xml-stylesheet href="https://evil.test/x.css"?>${wrap("<rect/>")}`
      )
    ).toBe(false)
    expect(isSafeSvg(wrap(`<rect width="10" height="10"/>`))).toBe(true)
  })
})
