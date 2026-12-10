import { afterEach, describe, expect, it, vi } from "vitest"

import {
  isRaiwBusy,
  parseRaiwHealth,
  probeRaiwGpu,
  removeInvisibleWatermark,
} from "./raiw"

// fake key for tests only
const RAIW_KEY = "test-raiw-key-0123456789abcdef0123456789ab"
vi.mock("@/server/env", () => ({
  env: () => ({ RAIW_GATEWAY_API_KEY: RAIW_KEY }),
}))

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(120, 1),
])

vi.mock("./config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./config")>()),
  raiwGatewayUrl: () => "http://raiw.test",
}))

describe("parseRaiwHealth", () => {
  it("ready only when the gateway reports gpu.available = true", () => {
    expect(
      parseRaiwHealth({
        status: "ok",
        gpu: { available: true, name: "NVIDIA L4", memory_mb: 23034 },
      })
    ).toEqual({ state: "ready", gpuName: "NVIDIA L4", memoryMb: 23034 })
    expect(
      parseRaiwHealth({
        gpu: { available: false, error: "CUDA not available" },
      })
    ).toEqual({ state: "no_gpu" })
  })

  it("an older gateway without the gpu field, or junk, counts as no GPU", () => {
    expect(parseRaiwHealth({ status: "ok", model_loaded: true })).toEqual({
      state: "no_gpu",
    })
    expect(parseRaiwHealth(null)).toEqual({ state: "no_gpu" })
    expect(parseRaiwHealth({ gpu: { available: "yes" } })).toEqual({
      state: "no_gpu",
    })
  })

  it("missing name / memory stay null", () => {
    expect(parseRaiwHealth({ gpu: { available: true } })).toEqual({
      state: "ready",
      gpuName: null,
      memoryMb: null,
    })
  })
})

describe("probeRaiwGpu", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("calls /health on the configured gateway", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ gpu: { available: true, name: "RTX 4090" } })
    )
    vi.stubGlobal("fetch", fetchMock)
    await expect(probeRaiwGpu()).resolves.toMatchObject({ state: "ready" })
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(
      "http://raiw.test/health"
    )
  })

  it("busy only when /health says so", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ busy: true }))
    )
    await expect(isRaiwBusy()).resolves.toBe(true)
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed")
      })
    )
    await expect(isRaiwBusy()).resolves.toBe(false)
  })

  it("network error, timeout or non-2xx -> unreachable (never throws)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed")
      })
    )
    await expect(probeRaiwGpu()).resolves.toEqual({ state: "unreachable" })
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("bad gateway", { status: 502 }))
    )
    await expect(probeRaiwGpu()).resolves.toEqual({ state: "unreachable" })
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { status: 200 }))
    )
    await expect(probeRaiwGpu()).resolves.toEqual({ state: "unreachable" })
  })
})

describe("removeInvisibleWatermark", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("posts the image with the bearer key and returns the image bytes", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(new Uint8Array(PNG), { status: 200 })
    )
    vi.stubGlobal("fetch", fetchMock)
    const res = await removeInvisibleWatermark(PNG, { timeoutMs: 1_000 })
    expect(res).toEqual({ ok: true, buffer: PNG })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe("http://raiw.test/v1/images/remove-invisible")
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${RAIW_KEY}`
    )
    expect((init.body as FormData).get("image")).toBeInstanceOf(Blob)
  })

  it("a 200 that is not an image is a failure (the image is kept upstream)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>proxy</html>".repeat(10)))
    )
    await expect(
      removeInvisibleWatermark(PNG, { timeoutMs: 1_000 })
    ).resolves.toEqual({ ok: false, reason: "response is not an image" })
  })

  it("504 is reported as a timeout; the key never appears in a reason", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response('{"detail":"processing timed out"}', { status: 504 })
      )
    )
    const res = await removeInvisibleWatermark(PNG, { timeoutMs: 1_000 })
    expect(res).toMatchObject({ ok: false, timedOut: true })
    expect(JSON.stringify(res)).not.toContain(RAIW_KEY)
  })

  it("our own timeout -> timedOut", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "TimeoutError"))
            )
          })
      )
    )
    await expect(
      removeInvisibleWatermark(PNG, { timeoutMs: 20 })
    ).resolves.toEqual({ ok: false, reason: "timeout", timedOut: true })
  })
})
