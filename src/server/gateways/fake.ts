// GATEWAY_FAKE=1: generateImage never calls a gateway. It answers a real PNG drawn by renderFakeImage (the "gemini" one
// carries the fake sparkle watermark so the removal step runs end to end) after a short random delay.
// Prompt directives (stripped before rendering) let UI / e2e tests drive the error paths:
//   [fail:<code>]              throw GatewayError(<code>)   e.g. [fail:usage_limit], [fail:no_image]
//   [[fake:error=<code>]]      same (spelling of .agents/skills/port-gateway)
//   [[fake:delay=<ms>]]        delay before answering (0..60000)
// Framework-free (worker-safe).
import { renderFakeImage } from "@/server/image/fake-render"

import { GatewayError, isGatewayErrorCode } from "./errors"
import type { GenerateImageInput, GenerateImageResult } from "./types"

const FAIL_RE = /\[fail:([A-Za-z_]+)\]|\[\[fake:error=([A-Za-z_]+)\]\]/
const DELAY_RE = /\[\[fake:delay=(\d{1,5})\]\]/
const DIRECTIVES_RE = /\[fail:[A-Za-z_]+\]|\[\[fake:[a-z]+=[A-Za-z0-9_]+\]\]/g
const SIZE_RE = /^(\d{2,5})x(\d{2,5})$/
const RATIO_RE = /aspect ratio\s*(?:of\s*)?(\d{1,2})\s*:\s*(\d{1,2})/i
/** fake images stay small: fast, but big enough for the pipeline (thumbs, logo grid) */
const FAKE_LONG_EDGE = 1024

export interface FakeDirectives {
  failCode?: string
  delayMs?: number
  prompt: string
}

export function parseFakeDirectives(prompt: string): FakeDirectives {
  const fail = FAIL_RE.exec(prompt)
  const delay = DELAY_RE.exec(prompt)
  return {
    failCode: fail ? (fail[1] ?? fail[2]) : undefined,
    delayMs: delay ? Math.min(60_000, Number(delay[1])) : undefined,
    prompt: prompt.replace(DIRECTIVES_RE, "").replace(/\s+/g, " ").trim(),
  }
}

/** Output size: explicit WxH, else the "aspect ratio W:H" sentence of the prompt, else square. Long edge 1024. */
export function fakeSize(
  size: string | undefined,
  prompt: string
): { width: number; height: number } {
  let w = 1
  let h = 1
  const s = size ? SIZE_RE.exec(size) : null
  const r = RATIO_RE.exec(prompt)
  if (s) {
    w = Number(s[1])
    h = Number(s[2])
  } else if (r) {
    w = Number(r[1])
    h = Number(r[2])
  }
  if (!(w > 0 && h > 0)) w = h = 1
  const scale = FAKE_LONG_EDGE / Math.max(w, h)
  return { width: Math.round(w * scale), height: Math.round(h * scale) }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}

export async function fakeGenerateImage(
  input: GenerateImageInput
): Promise<GenerateImageResult> {
  const started = Date.now()
  const provider = input.account.provider
  const d = parseFakeDirectives(input.prompt)
  await sleep(d.delayMs ?? 400 + Math.floor(Math.random() * 1100), input.signal)
  if (d.failCode) {
    throw new GatewayError({
      code: isGatewayErrorCode(d.failCode) ? d.failCode : "internal",
      provider,
      detail: `fake failure (${d.failCode})`,
      retryAfterSec: d.failCode === "usage_limit" ? 300 : undefined,
    })
  }
  const { width, height } = fakeSize(input.size, d.prompt)
  const buffer = await renderFakeImage({
    prompt: d.prompt || "fake",
    provider,
    width,
    height,
    seed: Math.floor(Math.random() * 2 ** 31),
  })
  const model =
    input.model?.trim() ||
    input.account.defaultModel?.trim() ||
    (provider === "chatgpt" ? "gpt-image-2" : "gemini-flash")
  return { buffer, mime: "image/png", model, durationMs: Date.now() - started }
}
