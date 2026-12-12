// HTTP plumbing shared by the gateway clients: timeout + caller AbortSignal, network errors -> GatewayError, safe
// JSON reading, multipart body of /v1/images/edits, image sniffing. Uses the global fetch / FormData / Blob of Node 24.
// Framework-free (worker-safe). Never logs; error messages are redacted (errors.ts).
import type { AiProvider } from "@/server/db/enums"

import {
  GatewayError,
  gatewayErrorFromHttp,
  gatewayErrorFromNetwork,
} from "./errors"
import { GATEWAY_MAX_IMAGES, type GatewayImage } from "./types"

export interface GatewayFetchOptions {
  provider: AiProvider
  timeoutMs: number
  /** caller cancellation (worker shutdown, batch cancel): rethrown as-is (an AbortError), never mapped */
  signal?: AbortSignal
}

/**
 * fetch with a timeout. Network failure -> GatewayError GATEWAY_UNAVAILABLE; our timeout -> GatewayError timeout;
 * caller abort -> the caller's abort reason is thrown unchanged. HTTP errors are NOT thrown here.
 */
export async function gatewayFetch(
  url: string,
  init: RequestInit,
  opts: GatewayFetchOptions
): Promise<Response> {
  if (opts.signal?.aborted) throw abortReason(opts.signal)
  const timeout = AbortSignal.timeout(opts.timeoutMs)
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
  try {
    return await fetch(url, { ...init, signal, redirect: "error" })
  } catch (e) {
    if (opts.signal?.aborted) throw abortReason(opts.signal)
    throw gatewayErrorFromNetwork(opts.provider, e, timeout.aborted)
  }
}

function abortReason(signal: AbortSignal): unknown {
  return (
    signal.reason ??
    new DOMException("The operation was aborted.", "AbortError")
  )
}

/** Body as JSON (null when empty / not JSON). Bounded by the fetch timeout. */
export async function readJson(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => "")
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text.slice(0, 2000)
  }
}

/** Throw the mapped GatewayError for a non-2xx generation response. */
export async function throwHttpError(
  provider: AiProvider,
  res: Response
): Promise<never> {
  const body = await readJson(res)
  throw gatewayErrorFromHttp(
    provider,
    res.status,
    body,
    res.headers.get("retry-after")
  )
}

// ---------------------------------------------------------------------------------------------------------------
// images
// ---------------------------------------------------------------------------------------------------------------

/** Image type by magic bytes (never trust a declared MIME). */
export function sniffImageMime(buf: Uint8Array): string | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  )
    return "image/png"
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return "image/jpeg"
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  )
    return "image/webp"
  return null
}

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
}

/** File part for multipart: real type (magic bytes) and a matching extension (the Gemini gateway needs it). */
export function imagePart(
  img: GatewayImage,
  baseName: string
): { blob: Blob; fileName: string } {
  const mime = sniffImageMime(img.buffer) ?? img.mime
  const ext = EXT[mime] ?? "png"
  const blob = new Blob([new Uint8Array(img.buffer)], { type: mime })
  return { blob, fileName: `${baseName}.${ext}` }
}

export interface EditsForm {
  prompt: string
  model?: string
  images: GatewayImage[]
  mask?: GatewayImage
  size?: string
}

/**
 * The reference images of one request, all of them in prompt order. More than GATEWAY_MAX_IMAGES is a bug of the
 * caller: fail (bad_request) instead of dropping the last ones (the person / background would vanish while the
 * prompt still describes them).
 */
export function referenceImages(
  provider: AiProvider,
  images: readonly GatewayImage[]
): GatewayImage[] {
  if (images.length > GATEWAY_MAX_IMAGES)
    throw new GatewayError({
      code: "bad_request",
      provider,
      detail: `${images.length} reference images (max ${GATEWAY_MAX_IMAGES})`,
    })
  return [...images]
}

/**
 * multipart/form-data of POST /v1/images/edits (same shape for both gateways): prompt, model, n=1,
 * response_format=b64_json, image[] (1..GATEWAY_MAX_IMAGES), mask (ChatGPT only), size (Gemini only - pass it only
 * for Gemini).
 */
export function buildEditsForm(f: EditsForm): FormData {
  const form = new FormData()
  form.append("prompt", f.prompt)
  if (f.model) form.append("model", f.model)
  form.append("n", "1")
  form.append("response_format", "b64_json")
  if (f.size) form.append("size", f.size)
  f.images.forEach((img, i) => {
    const part = imagePart(img, `image-${i + 1}`)
    form.append("image[]", part.blob, part.fileName)
  })
  if (f.mask) {
    const part = imagePart(f.mask, "mask")
    form.append("mask", part.blob, part.fileName)
  }
  return form
}

/** `{created, data:[{b64_json}]}` -> image bytes. Missing / empty / not an image -> GatewayError no_image. */
export function decodeImagesResponse(
  provider: AiProvider,
  body: unknown
): { buffer: Buffer; mime: string } {
  const data =
    body && typeof body === "object"
      ? (body as { data?: unknown }).data
      : undefined
  const first = Array.isArray(data) ? (data[0] as unknown) : undefined
  const b64 =
    first && typeof first === "object"
      ? (first as { b64_json?: unknown }).b64_json
      : undefined
  if (typeof b64 !== "string" || b64.length === 0)
    throw new GatewayError({ code: "no_image", provider, detail: "empty data" })
  const clean = b64.replace(/^data:[^,]*,/, "")
  const buffer = Buffer.from(clean, "base64")
  const mime = sniffImageMime(buffer)
  if (!mime || buffer.length < 64)
    throw new GatewayError({
      code: "no_image",
      provider,
      detail: "not an image",
    })
  return { buffer, mime }
}
