// Pure parts of the upload client: downscale rule (> maxEdge on the longest edge, aspect kept), HEIC detection, file
// name of a re-encoded HEIC, and the early reject of an already-cancelled upload.
import { describe, expect, it } from "vitest"

import {
  isHeicFile,
  scaledSize,
  UPLOAD_ACCEPT,
  uploadFileName,
  uploadImage,
} from "./upload-client"

describe("scaledSize", () => {
  it("keeps photos within the limit", () => {
    expect(scaledSize(4000, 3000, 4096)).toEqual({
      width: 4000,
      height: 3000,
      scaled: false,
    })
  })
  it("scales the longest edge down to the limit, aspect kept", () => {
    expect(scaledSize(8192, 6144, 4096)).toEqual({
      width: 4096,
      height: 3072,
      scaled: true,
    })
    expect(scaledSize(3000, 9000, 4096)).toEqual({
      width: 1365,
      height: 4096,
      scaled: true,
    })
  })
})

describe("HEIC", () => {
  const blob = (type: string, name?: string) =>
    Object.assign(new Blob(["x"], { type }), name ? { name } : {})
  it("detects HEIC/HEIF by type or, without a type, by name", () => {
    expect(isHeicFile(blob("image/heic"))).toBe(true)
    expect(isHeicFile(blob("image/HEIF"))).toBe(true)
    expect(isHeicFile(blob("image/heic-sequence"))).toBe(true)
    expect(isHeicFile(blob("", "IMG_0001.HEIC"))).toBe(true)
    expect(isHeicFile(blob("image/jpeg", "IMG_0001.heic"))).toBe(false)
    expect(isHeicFile(blob("image/png", "a.png"))).toBe(false)
  })
  it("pickers do not offer HEIC (iOS converts to JPEG)", () => {
    expect(UPLOAD_ACCEPT).not.toMatch(/heic|heif/)
  })
  it("renames a re-encoded HEIC to .jpg", () => {
    const jpeg = new Blob(["x"], { type: "image/jpeg" })
    expect(uploadFileName("IMG_1.HEIC", jpeg, "source.jpg")).toBe("IMG_1.jpg")
    expect(uploadFileName("a.png", jpeg, "source.jpg")).toBe("a.png")
    expect(uploadFileName(undefined, jpeg, "source.jpg")).toBe("source.jpg")
    const heic = new Blob(["x"], { type: "image/heic" })
    expect(uploadFileName("IMG_1.heic", heic, "x")).toBe("IMG_1.heic")
  })
})

describe("uploadImage", () => {
  it("rejects at once when the signal is already aborted (nothing is sent)", async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(
      uploadImage(new Blob(["x"]), "source", { signal: ctrl.signal })
    ).rejects.toMatchObject({ code: "aborted" })
  })
})
