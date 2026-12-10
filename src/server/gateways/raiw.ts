// raiw-gateway (gateway/raiw, remove-ai-watermarks) client: GPU probe for the SynthID setting (enable only with a CUDA
// GPU), busy check, and POST /v1/images/remove-invisible. Never throws: failures come back as a reason string.
// Framework-free (worker-safe). The bearer key never appears in a reason.
import { env } from "@/server/env"

import { raiwGatewayUrl } from "./config"
import { sniffImageMime } from "./http"

/** Short: the settings page waits for it. */
export const RAIW_PROBE_TIMEOUT_MS = 3_000

export type RaiwGpuStatus =
  | { state: "ready"; gpuName: string | null; memoryMb: number | null }
  | { state: "no_gpu" }
  | { state: "unreachable" }

/** GET /health body -> status. A body without `gpu` (older gateway) counts as no GPU. */
export function parseRaiwHealth(body: unknown): RaiwGpuStatus {
  const gpu =
    body && typeof body === "object"
      ? (body as { gpu?: unknown }).gpu
      : undefined
  if (!gpu || typeof gpu !== "object") return { state: "no_gpu" }
  const g = gpu as { available?: unknown; name?: unknown; memory_mb?: unknown }
  if (g.available !== true) return { state: "no_gpu" }
  return {
    state: "ready",
    gpuName: typeof g.name === "string" && g.name ? g.name : null,
    memoryMb:
      typeof g.memory_mb === "number" && Number.isFinite(g.memory_mb)
        ? g.memory_mb
        : null,
  }
}

async function getHealth(timeoutMs: number): Promise<unknown> {
  const res = await fetch(`${raiwGatewayUrl()}/health`, {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "error",
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function probeRaiwGpu(
  opts: { timeoutMs?: number } = {}
): Promise<RaiwGpuStatus> {
  try {
    return parseRaiwHealth(
      await getHealth(opts.timeoutMs ?? RAIW_PROBE_TIMEOUT_MS)
    )
  } catch {
    return { state: "unreachable" }
  }
}

/** true while the gateway is still working on an image (also one whose caller gave up). Unknown -> false. */
export async function isRaiwBusy(
  opts: { timeoutMs?: number } = {}
): Promise<boolean> {
  try {
    const body = await getHealth(opts.timeoutMs ?? RAIW_PROBE_TIMEOUT_MS)
    return (
      !!body &&
      typeof body === "object" &&
      (body as { busy?: unknown }).busy === true
    )
  } catch {
    return false
  }
}

export type RaiwRemoveResult =
  | { ok: true; buffer: Buffer }
  | { ok: false; reason: string; timedOut?: boolean }

/** One image through the diffusion backend. The answer must be a real image (magic bytes), else ok: false. */
export async function removeInvisibleWatermark(
  png: Buffer,
  opts: { timeoutMs: number }
): Promise<RaiwRemoveResult> {
  const key = env().RAIW_GATEWAY_API_KEY
  const form = new FormData()
  form.append(
    "image",
    new Blob([new Uint8Array(png)], { type: "image/png" }),
    "image.png"
  )
  const timeout = AbortSignal.timeout(opts.timeoutMs)
  let res: Response
  try {
    res = await fetch(`${raiwGatewayUrl()}/v1/images/remove-invisible`, {
      method: "POST",
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      body: form,
      signal: timeout,
      redirect: "error",
    })
  } catch (e) {
    if (timeout.aborted) return { ok: false, reason: "timeout", timedOut: true }
    return {
      ok: false,
      reason: e instanceof Error ? e.message : "raiw gateway unreachable",
    }
  }
  try {
    if (!res.ok) {
      const body = (await res.text().catch(() => "")).slice(0, 200)
      return {
        ok: false,
        reason: `HTTP ${res.status}${body ? ` ${body}` : ""}`,
        ...(res.status === 504 ? { timedOut: true } : {}),
      }
    }
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.length < 64 || !sniffImageMime(buffer))
      return { ok: false, reason: "response is not an image" }
    return { ok: true, buffer }
  } catch (e) {
    if (timeout.aborted) return { ok: false, reason: "timeout", timedOut: true }
    return {
      ok: false,
      reason: e instanceof Error ? e.message : "cannot read response",
    }
  }
}
