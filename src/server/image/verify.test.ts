// verifyOutput must reject every kind of leftover metadata and accept our own
// clean output.
import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { exifValuesFor, pickPhoneProfileFrom } from "./exif/camera-profiles"
import { writeImageExif, type ExifValues } from "./exif/exif-writer"
import { createRng } from "./rng"
import {
  ascii,
  concatBytes,
  injectJpegSegments,
  jpegSegment,
} from "./test-utils"
import { findForbiddenToken, verifyOutput } from "./verify"

const W = 320
const H = 240

async function bareJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: W, height: H, channels: 3, background: "#88aacc" },
  })
    .jpeg({ quality: 95, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toBuffer()
}

function ourExif(model = "iPhone 15 Pro"): ExifValues {
  const profile = pickPhoneProfileFrom(createRng(1), [model])
  return {
    ...exifValuesFor({
      profile,
      width: W,
      height: H,
      takenAt: new Date(Date.UTC(2026, 10, 1, 3, 0, 0)),
    }),
    utcOffsetMinutes: 420,
  }
}

async function goodJpeg(values: ExifValues = ourExif()): Promise<Buffer> {
  const written = writeImageExif(await bareJpeg(), values)
  expect(written.applied).toBe(true)
  return Buffer.from(written.bytes)
}

async function expectCode(jpg: Buffer, code: string) {
  await expect(
    verifyOutput(jpg, { width: W, height: H })
  ).rejects.toMatchObject({
    name: "OutputVerificationError",
    code,
  })
}

describe("verifyOutput", () => {
  it("accepts our clean output (also for a Pixel: Make 'Google' is a real device make)", async () => {
    const report = await verifyOutput(await goodJpeg(), { width: W, height: H })
    expect(report.hasExif).toBe(true)
    expect(report.exifTags.exif).toContain(0x9003)
    const pixel = await verifyOutput(await goodJpeg(ourExif("Pixel 8 Pro")), {
      width: W,
      height: H,
    })
    expect(pixel.hasExif).toBe(true)
  })

  it("accepts a master Buffer for the size check", async () => {
    const master = await sharp({
      create: { width: W, height: H, channels: 3, background: "#000" },
    })
      .png()
      .toBuffer()
    await expect(verifyOutput(await goodJpeg(), master)).resolves.toBeTruthy()
  })

  it("rejects non-JPEG, wrong size, missing EXIF", async () => {
    const png = await sharp({
      create: { width: W, height: H, channels: 3, background: "#000" },
    })
      .png()
      .toBuffer()
    await expectCode(png, "not_jpeg")
    await expect(
      verifyOutput(await goodJpeg(), { width: W + 1, height: H })
    ).rejects.toMatchObject({
      code: "dimensions_mismatch",
    })
    await expectCode(await bareJpeg(), "exif_missing")
    await expect(
      verifyOutput(
        await bareJpeg(),
        { width: W, height: H },
        { requireExif: false }
      )
    ).resolves.toMatchObject({ hasExif: false })
  })

  it("rejects XMP, C2PA/JUMBF (APP11), IPTC (APP13), COM", async () => {
    const good = await goodJpeg()
    await expectCode(
      injectJpegSegments(good, [
        jpegSegment(
          0xe1,
          concatBytes([
            ascii("http://ns.adobe.com/xap/1.0/\0"),
            ascii("<x:xmpmeta/>"),
          ])
        ),
      ]),
      "has_xmp"
    )
    await expect(
      verifyOutput(
        injectJpegSegments(good, [jpegSegment(0xeb, ascii("JPxxjumbc2pa"))]),
        { width: W, height: H }
      )
    ).rejects.toMatchObject({
      code: expect.stringMatching(/forbidden_marker|unexpected_segment/),
    })
    await expect(
      verifyOutput(
        injectJpegSegments(good, [
          jpegSegment(0xed, ascii("Photoshop 3.0\x008BIM")),
        ]),
        { width: W, height: H }
      )
    ).rejects.toMatchObject({
      code: expect.stringMatching(/has_iptc|unexpected_segment/),
    })
    await expectCode(
      injectJpegSegments(good, [jpegSegment(0xfe, ascii("hello"))]),
      "unexpected_segment"
    )
  })

  it("rejects a second EXIF block and foreign EXIF strings", async () => {
    const good = await goodJpeg()
    const twice = injectJpegSegments(good, [
      jpegSegment(
        0xe1,
        concatBytes([ascii("Exif\0\0"), Buffer.from(good.subarray(0, 0))])
      ),
    ])
    await expect(
      verifyOutput(twice, { width: W, height: H })
    ).rejects.toBeTruthy()

    const foreignMake = await goodJpeg({ ...ourExif(), make: "OpenAI" })
    await expectCode(foreignMake, "exif_mismatch")
    const foreignSoftware = await goodJpeg({
      ...ourExif(),
      software: "Made with Gemini",
    })
    await expectCode(foreignSoftware, "exif_mismatch")
  })

  it("rejects EXIF whose pixel size differs from the image", async () => {
    await expectCode(
      await goodJpeg({ ...ourExif(), width: 999 }),
      "exif_mismatch"
    )
  })

  it("findForbiddenToken matches spec tokens", () => {
    expect(findForbiddenToken(ascii("xx c2pa yy"))).toBe("c2pa")
    expect(findForbiddenToken(ascii("Made With AI"))).toBe("made with")
    expect(findForbiddenToken(ascii("synthID"))).toBe("synthid")
    expect(findForbiddenToken(ascii("iPhone 15 Pro"))).toBeNull()
  })
})
