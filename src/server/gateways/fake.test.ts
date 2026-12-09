// GATEWAY_FAKE: directives, output size, real PNG output, [fail:<code>] hook, abort.
import { describe, expect, it } from "vitest"

import { GatewayError } from "./errors"
import { fakeGenerateImage, fakeSize, parseFakeDirectives } from "./fake"
import { sniffImageMime } from "./http"
import type { GatewayAccountRef } from "./types"

const chatgpt: GatewayAccountRef = {
  id: "00000000-0000-7000-8000-000000000001",
  provider: "chatgpt",
  gatewayRef: "acct_000000000000000000000001",
}
const gemini: GatewayAccountRef = {
  id: "00000000-0000-7000-8000-000000000002",
  provider: "gemini",
  gatewayRef: "gemini-1",
}

describe("parseFakeDirectives", () => {
  it("reads [fail:code], [[fake:error=code]], [[fake:delay=ms]] and strips them", () => {
    expect(parseFakeDirectives("a cat [fail:usage_limit] on a sofa")).toEqual({
      failCode: "usage_limit",
      delayMs: undefined,
      prompt: "a cat on a sofa",
    })
    const d = parseFakeDirectives(
      "x [[fake:error=no_image]] [[fake:delay=99999]]"
    )
    expect(d.failCode).toBe("no_image")
    expect(d.delayMs).toBe(60_000)
    expect(d.prompt).toBe("x")
  })
})

describe("fakeSize", () => {
  it("explicit size, aspect-ratio sentence, square default; long edge 1024", () => {
    expect(fakeSize("1536x1024", "")).toEqual({ width: 1024, height: 683 })
    expect(fakeSize(undefined, "Use an aspect ratio of 9:16.")).toEqual({
      width: 576,
      height: 1024,
    })
    expect(fakeSize(undefined, "no ratio")).toEqual({
      width: 1024,
      height: 1024,
    })
  })
})

describe("fakeGenerateImage", () => {
  it("returns a real PNG with the model", async () => {
    const r = await fakeGenerateImage({
      account: chatgpt,
      prompt: "product photo [[fake:delay=0]]",
      images: [],
    })
    expect(r.mime).toBe("image/png")
    expect(sniffImageMime(r.buffer)).toBe("image/png")
    expect(r.model).toBe("gpt-image-2")
    const g = await fakeGenerateImage({
      account: { ...gemini, defaultModel: "gemini-pro" },
      prompt: "x [[fake:delay=0]]",
      images: [],
      size: "1024x1536",
    })
    expect(g.model).toBe("gemini-pro")
  })

  it("throws the requested GatewayError", async () => {
    const err = await fakeGenerateImage({
      account: gemini,
      prompt: "x [fail:usage_limit] [[fake:delay=0]]",
      images: [],
    }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GatewayError)
    expect((err as GatewayError).code).toBe("usage_limit")
    expect((err as GatewayError).retryable).toBe(true)
    expect((err as GatewayError).retryAfterSec).toBe(300)
    expect((err as GatewayError).provider).toBe("gemini")

    const unknown = await fakeGenerateImage({
      account: gemini,
      prompt: "x [fail:whatever] [[fake:delay=0]]",
      images: [],
    }).catch((e: unknown) => e)
    expect((unknown as GatewayError).code).toBe("internal")
  })

  it("rejects with the caller's abort reason", async () => {
    const ac = new AbortController()
    const p = fakeGenerateImage({
      account: chatgpt,
      prompt: "x [[fake:delay=5000]]",
      images: [],
      signal: ac.signal,
    })
    const reason = new Error("cancelled by test")
    ac.abort(reason)
    await expect(p).rejects.toBe(reason)
  })
})
