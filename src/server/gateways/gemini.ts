// Gemini image generation through the patched Gemini gateway (gateway/gemini, GEN-IMAGE PATCH 1): POST
// /v1/images/edits (multipart image[] 1..GATEWAY_MAX_IMAGES, real file extensions) or /v1/images/generations (JSON) without references.
// n=1, b64_json, `size` WxH (the gateway turns it into an aspect-ratio sentence), Bearer GEMINI_GATEWAY_API_KEY.
// One gateway holds every Google account: `account.gatewayRef` is the gateway's account id ("gacc_...") and is sent as
// header X-Gemini-Account so that account generates the image (the worker picks / fails over between accounts).
// No mask (Gemini web has none; the prompt builder sends a highlight image instead). Framework-free (worker-safe).
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

import { GEMINI_ACCOUNT_ID_RE } from "./admin/gemini-admin"
import { geminiApiKey, geminiGateway, GENERATE_TIMEOUT_MS } from "./config"
import { GatewayError } from "./errors"
import {
  buildEditsForm,
  decodeImagesResponse,
  gatewayFetch,
  readJson,
  referenceImages,
  throwHttpError,
} from "./http"
import type { GenerateImageInput, GenerateImageResult } from "./types"

const SIZE_RE = /^\d{2,5}x\d{2,5}$/

export async function generateGeminiImage(
  input: GenerateImageInput
): Promise<GenerateImageResult> {
  const instance = geminiGateway()
  if (!instance)
    throw new GatewayError({
      code: "GATEWAY_UNAVAILABLE",
      provider: "gemini",
      userMessage: t.errors.notConfigured.gemini,
      detail: "GEMINI_GATEWAYS not set",
    })
  const accountId = input.account.gatewayRef
  if (!GEMINI_ACCOUNT_ID_RE.test(accountId))
    throw new GatewayError({
      code: "auth_failed",
      provider: "gemini",
      userMessage: t.errors.geminiAccountGone,
      detail: "not a gateway account id",
    })
  const key = geminiApiKey()
  if (!key)
    throw new GatewayError({
      code: "GATEWAY_UNAVAILABLE",
      provider: "gemini",
      detail: "GEMINI_GATEWAY_API_KEY not set",
    })
  const model =
    input.model?.trim() || input.account.defaultModel?.trim() || undefined
  const size = input.size && SIZE_RE.test(input.size) ? input.size : undefined
  const started = Date.now()
  const headers = {
    Authorization: `Bearer ${key}`,
    "X-Gemini-Account": accountId,
  }
  const images = referenceImages("gemini", input.images)
  const opts = {
    provider: "gemini" as const,
    timeoutMs: GENERATE_TIMEOUT_MS.gemini,
    signal: input.signal,
  }

  const res =
    images.length > 0
      ? await gatewayFetch(
          `${instance.url}/v1/images/edits`,
          {
            method: "POST",
            headers,
            body: buildEditsForm({ prompt: input.prompt, model, images, size }),
          },
          opts
        )
      : await gatewayFetch(
          `${instance.url}/v1/images/generations`,
          {
            method: "POST",
            headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify({
              prompt: input.prompt,
              ...(model ? { model } : {}),
              n: 1,
              ...(size ? { size } : {}),
              response_format: "b64_json",
            }),
          },
          opts
        )
  if (!res.ok) await throwHttpError("gemini", res)
  const { buffer, mime } = decodeImagesResponse("gemini", await readJson(res))
  return { buffer, mime, model, durationMs: Date.now() - started }
}
