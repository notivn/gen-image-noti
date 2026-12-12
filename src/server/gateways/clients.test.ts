// ChatGPT / Gemini generation clients with a mocked fetch: endpoint choice, multipart fields (image[] + mask), JSON
// body of /generations, n=1 + b64_json, timeouts, error mapping, caller abort, and no secret in errors.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { generateChatgptImage } from "./chatgpt"
import { GatewayError } from "./errors"
import { generateGeminiImage } from "./gemini"
import { buildEditsForm } from "./http"
import {
  GATEWAY_MAX_IMAGES,
  type GatewayAccountRef,
  type GatewayImage,
} from "./types"

// fake keys for tests only
const CHATGPT_KEY = "test-chatgpt-key-0123456789abcdef0123456789"
const GEMINI_KEY = "test-gemini-key-0123456789abcdef01234567890"

vi.mock("./config", async (importOriginal) => {
  const orig = await importOriginal<typeof import("./config")>()
  return {
    ...orig,
    chatgptGatewayConfig: () => ({
      url: "http://chatgpt.test",
      authKey: CHATGPT_KEY,
    }),
    geminiGateway: () => ({ name: "gemini", url: "http://gemini.test" }),
    geminiApiKey: () => GEMINI_KEY,
  }
})

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(120, 1),
])
const JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(120, 2),
])
const png = (): GatewayImage => ({ buffer: PNG, mime: "image/png" })
// declared mime is wrong on purpose: the client sniffs the bytes
const jpg = (): GatewayImage => ({ buffer: JPG, mime: "image/png" })

const chatgpt: GatewayAccountRef = {
  id: "00000000-0000-7000-8000-000000000001",
  provider: "chatgpt",
  gatewayRef: "acct_000000000000000000000001",
}
const gemini: GatewayAccountRef = {
  id: "00000000-0000-7000-8000-000000000002",
  provider: "gemini",
  gatewayRef: "gacc_00000000000000000000000a",
}

const okBody = () =>
  new Response(
    JSON.stringify({
      created: 1,
      data: [{ b64_json: PNG.toString("base64") }],
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  )

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

function call(i = 0): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[i] as [string, RequestInit]
  return { url, init }
}

describe("buildEditsForm", () => {
  it("prompt, model, n=1, b64_json, size, image[] with real extensions, mask", async () => {
    const form = buildEditsForm({
      prompt: "p",
      model: "m",
      images: [png(), jpg()],
      mask: png(),
      size: "1024x1536",
    })
    expect(form.get("prompt")).toBe("p")
    expect(form.get("model")).toBe("m")
    expect(form.get("n")).toBe("1")
    expect(form.get("response_format")).toBe("b64_json")
    expect(form.get("size")).toBe("1024x1536")
    const images = form.getAll("image[]") as File[]
    expect(images.map((f) => f.name)).toEqual(["image-1.png", "image-2.jpg"])
    expect(images[1]!.type).toBe("image/jpeg")
    expect(Buffer.from(await images[0]!.arrayBuffer()).equals(PNG)).toBe(true)
    expect((form.get("mask") as File).name).toBe("mask.png")
  })
})

describe("generateChatgptImage", () => {
  it("references -> multipart /v1/images/edits with image[] + mask, Bearer key, no size", async () => {
    fetchMock.mockResolvedValue(okBody())
    const r = await generateChatgptImage({
      account: chatgpt,
      prompt: "make it blue",
      images: [png(), png(), png(), png()],
      mask: png(),
      size: "1024x1024",
    })
    expect(r.mime).toBe("image/png")
    expect(r.buffer.equals(PNG)).toBe(true)
    expect(r.model).toBe("gpt-image-2")
    const { url, init } = call()
    expect(url).toBe("http://chatgpt.test/v1/images/edits")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${CHATGPT_KEY}`
    )
    expect(init.redirect).toBe("error")
    expect(init.signal).toBeInstanceOf(AbortSignal)
    const form = init.body as FormData
    // every reference goes out (products + person + background), none silently dropped
    expect(form.getAll("image[]")).toHaveLength(4)
    expect(form.get("mask")).toBeInstanceOf(File)
    expect(form.get("size")).toBeNull()
    expect(form.get("n")).toBe("1")
  })

  it("more than GATEWAY_MAX_IMAGES references -> bad_request, nothing sent", async () => {
    fetchMock.mockResolvedValue(okBody())
    await expect(
      generateChatgptImage({
        account: chatgpt,
        prompt: "x",
        images: Array.from({ length: GATEWAY_MAX_IMAGES + 1 }, () => png()),
      })
    ).rejects.toMatchObject({ code: "bad_request" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("no reference -> JSON /v1/images/generations with the account model", async () => {
    fetchMock.mockResolvedValue(okBody())
    await generateChatgptImage({
      account: { ...chatgpt, defaultModel: "gpt-image-1" },
      prompt: "a mug",
      images: [],
    })
    const { url, init } = call()
    expect(url).toBe("http://chatgpt.test/v1/images/generations")
    expect(JSON.parse(init.body as string)).toEqual({
      prompt: "a mug",
      model: "gpt-image-1",
      n: 1,
      response_format: "b64_json",
    })
  })

  it("maps HTTP errors and never leaks the key", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            message: `quota for ${CHATGPT_KEY}`,
            code: "image_quota_exhausted",
          },
        }),
        { status: 429, headers: { "retry-after": "60" } }
      )
    )
    const e = (await generateChatgptImage({
      account: chatgpt,
      prompt: "x",
      images: [],
    }).catch((err: unknown) => err)) as GatewayError
    expect(e).toBeInstanceOf(GatewayError)
    expect(e.code).toBe("usage_limit")
    expect(e.retryAfterSec).toBe(60)
    expect(`${e.message} ${e.userMessage} ${e.detail}`).not.toContain(
      CHATGPT_KEY
    )
  })

  it("empty data -> no_image", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ created: 1, data: [] }), { status: 200 })
    )
    await expect(
      generateChatgptImage({ account: chatgpt, prompt: "x", images: [] })
    ).rejects.toMatchObject({ code: "no_image", retryable: false })
  })

  it("connection refused -> GATEWAY_UNAVAILABLE", async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new TypeError("fetch failed"), {
        cause: { code: "ECONNREFUSED" },
      })
    )
    await expect(
      generateChatgptImage({ account: chatgpt, prompt: "x", images: [] })
    ).rejects.toMatchObject({ code: "GATEWAY_UNAVAILABLE" })
  })

  it("caller abort is rethrown unchanged (not a GatewayError)", async () => {
    const ac = new AbortController()
    const reason = new Error("batch cancelled")
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError"))
          )
        })
    )
    const p = generateChatgptImage({
      account: chatgpt,
      prompt: "x",
      images: [],
      signal: ac.signal,
    })
    ac.abort(reason)
    await expect(p).rejects.toBe(reason)
  })
})

describe("generateGeminiImage", () => {
  it("references -> multipart edits with the account header, size sent, no mask", async () => {
    fetchMock.mockResolvedValue(okBody())
    await generateGeminiImage({
      account: { ...gemini, defaultModel: "gemini-pro" },
      prompt: "x",
      images: [jpg()],
      mask: png(),
      size: "1024x1536",
    })
    const { url, init } = call()
    expect(url).toBe("http://gemini.test/v1/images/edits")
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe(`Bearer ${GEMINI_KEY}`)
    expect(headers["X-Gemini-Account"]).toBe(gemini.gatewayRef)
    const form = init.body as FormData
    expect(form.get("size")).toBe("1024x1536")
    expect(form.get("model")).toBe("gemini-pro")
    expect(form.get("mask")).toBeNull()
    expect((form.getAll("image[]")[0] as File).name).toBe("image-1.jpg")
  })

  it("no reference -> /v1/images/generations JSON; invalid size dropped", async () => {
    fetchMock.mockResolvedValue(okBody())
    await generateGeminiImage({
      account: gemini,
      prompt: "x",
      images: [],
      size: "huge",
    })
    const { url, init } = call()
    expect(url).toBe("http://gemini.test/v1/images/generations")
    expect((init.headers as Record<string, string>)["X-Gemini-Account"]).toBe(
      gemini.gatewayRef
    )
    expect(JSON.parse(init.body as string)).toEqual({
      prompt: "x",
      n: 1,
      response_format: "b64_json",
    })
  })

  it("old instance-name ref -> auth_failed without calling fetch", async () => {
    await expect(
      generateGeminiImage({
        account: { ...gemini, gatewayRef: "gemini-1" },
        prompt: "x",
        images: [],
      })
    ).rejects.toMatchObject({ code: "auth_failed" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("account unknown to the gateway (404) -> auth_failed; not ready (503) -> busy", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          detail: `Không có tài khoản Gemini '${gemini.gatewayRef}'.`,
        }),
        { status: 404 }
      )
    )
    await expect(
      generateGeminiImage({ account: gemini, prompt: "x", images: [] })
    ).rejects.toMatchObject({ code: "auth_failed" })
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Gemini chưa sẵn sàng" }), {
        status: 503,
      })
    )
    await expect(
      generateGeminiImage({ account: gemini, prompt: "x", images: [] })
    ).rejects.toMatchObject({ code: "busy" })
  })

  it("cookie 401 -> auth_failed; 422 -> no_image", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Cookie expired" }), {
        status: 401,
      })
    )
    await expect(
      generateGeminiImage({ account: gemini, prompt: "x", images: [] })
    ).rejects.toMatchObject({ code: "auth_failed" })
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "No image" }), { status: 422 })
    )
    await expect(
      generateGeminiImage({ account: gemini, prompt: "x", images: [] })
    ).rejects.toMatchObject({ code: "no_image" })
  })
})
