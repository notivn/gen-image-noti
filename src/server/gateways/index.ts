// The ONLY entry point the app (worker) uses to generate an image through a gateway (AGENTS.md rule 7/8: one request
// = one image; account choice, retries and the N-image loop live in the worker). Contract: team brief [A].
// GATEWAY_FAKE=1 -> fake.ts answers (no network). Framework-free (worker-safe).
import { isGatewayFake as envGatewayFake } from "@/server/env"

import { generateChatgptImage } from "./chatgpt"
import { GatewayError } from "./errors"
import { fakeGenerateImage } from "./fake"
import { generateGeminiImage } from "./gemini"
import type { GenerateImageInput, GenerateImageResult } from "./types"

export type {
  GatewayAccountRef,
  GatewayImage,
  GenerateImageInput,
  GenerateImageResult,
} from "./types"
export {
  ACCOUNT_ERROR_STATUS,
  GATEWAY_ERROR_CODES,
  GatewayError,
  isGatewayError,
  isGatewayErrorCode,
  RETRYABLE,
  type GatewayErrorCode,
} from "./errors"
export { CHATGPT_DEFAULT_MODEL } from "./chatgpt"
export { GENERATE_TIMEOUT_MS } from "./config"

/** GATEWAY_FAKE=1: generateImage returns renderFakeImage output (see fake.ts for the [fail:<code>] hook). */
export function isGatewayFake(): boolean {
  return envGatewayFake()
}

/**
 * Generate ONE image. Throws GatewayError (code, retryable, retryAfterSec, Vietnamese userMessage) on any gateway
 * failure; rethrows the caller's abort reason unchanged when `input.signal` aborts.
 */
export async function generateImage(
  input: GenerateImageInput
): Promise<GenerateImageResult> {
  if (!input.prompt.trim())
    throw new GatewayError({
      code: "bad_request",
      provider: input.account.provider,
      detail: "empty prompt",
    })
  if (isGatewayFake()) return fakeGenerateImage(input)
  return input.account.provider === "gemini"
    ? generateGeminiImage(input)
    : generateChatgptImage(input)
}
