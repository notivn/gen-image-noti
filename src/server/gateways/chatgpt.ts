// ChatGPT image generation through chatgpt2api 3.2.2 (gateway/chatgpt): POST /v1/images/edits (multipart, image[] +
// optional mask) or /v1/images/generations (JSON) when there is no reference image. n=1, b64_json, Bearer
// CHATGPT_GATEWAY_AUTH_KEY. `size` is NEVER sent (chatgpt2api has no real size; it would inject a Chinese sentence into
// the prompt) - the prompt builder appends an English aspect-ratio sentence instead (.agents/references/gateway-chatgpt.md).
// The gateway picks the pool account itself; `account` only provides the model. Framework-free (worker-safe).
import { chatgptGatewayConfig, GENERATE_TIMEOUT_MS } from "./config"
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

export const CHATGPT_DEFAULT_MODEL = "gpt-image-2"

export async function generateChatgptImage(
  input: GenerateImageInput
): Promise<GenerateImageResult> {
  const { url, authKey } = chatgptGatewayConfig()
  if (!authKey)
    throw new GatewayError({
      code: "GATEWAY_UNAVAILABLE",
      provider: "chatgpt",
      detail: "CHATGPT_GATEWAY_AUTH_KEY not set",
    })
  const model =
    input.model?.trim() ||
    input.account.defaultModel?.trim() ||
    CHATGPT_DEFAULT_MODEL
  const started = Date.now()
  const headers = { Authorization: `Bearer ${authKey}` }
  const images = referenceImages("chatgpt", input.images)

  const res =
    images.length > 0
      ? await gatewayFetch(
          `${url}/v1/images/edits`,
          {
            method: "POST",
            headers,
            body: buildEditsForm({
              prompt: input.prompt,
              model,
              images,
              mask: input.mask,
            }),
          },
          {
            provider: "chatgpt",
            timeoutMs: GENERATE_TIMEOUT_MS.chatgpt,
            signal: input.signal,
          }
        )
      : await gatewayFetch(
          `${url}/v1/images/generations`,
          {
            method: "POST",
            headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify({
              prompt: input.prompt,
              model,
              n: 1,
              response_format: "b64_json",
            }),
          },
          {
            provider: "chatgpt",
            timeoutMs: GENERATE_TIMEOUT_MS.chatgpt,
            signal: input.signal,
          }
        )
  if (!res.ok) await throwHttpError("chatgpt", res)
  const { buffer, mime } = decodeImagesResponse("chatgpt", await readJson(res))
  return { buffer, mime, model, durationMs: Date.now() - started }
}
