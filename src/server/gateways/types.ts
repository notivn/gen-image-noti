// Shared types of the gateway client (src/server/gateways/**). Framework-free: the worker imports them.
// Contract: team brief [A] (generateImage + GatewayError), architecture.md §5.
import type { AiProvider } from "@/server/db/enums"

/**
 * Reference images per request (= prompt-builder MAX_REFERENCE_IMAGES: up to 6 products + person + background). The
 * Gemini gateway accepts up to this many (gateway/gemini/app/config.py `edit_max_images`), the ChatGPT gateway 16.
 * Never cut silently: the prompt numbers every image ("Image 4 shows the person"), so a dropped one breaks it.
 */
export const GATEWAY_MAX_IMAGES = 8

/** One image sent to / received from a gateway. */
export interface GatewayImage {
  buffer: Buffer
  mime: string
  fileName?: string
}

/** The ai_accounts row the request runs on (gateway_ref semantics: architecture.md §4). */
export interface GatewayAccountRef {
  id: string
  provider: AiProvider
  /** chatgpt: pool account id ("acct_" + 24 hex); gemini: instance name from GEMINI_GATEWAYS */
  gatewayRef: string
  defaultModel?: string | null
}

export interface GenerateImageInput {
  account: GatewayAccountRef
  prompt: string
  /** 0..MAX_REFERENCE_IMAGES (8) reference images, in prompt order; 0 => /v1/images/generations */
  images: GatewayImage[]
  /**
   * ChatGPT only (PNG, transparent = edit area); ignored for Gemini. Note: chatgpt2api composites the mask into the
   * alpha channel of EVERY reference image (the last mask is reused for images after the first), so send a mask only
   * when the other references may carry it too.
   */
  mask?: GatewayImage
  /** "1024x1024" etc. Gemini only (turned into an aspect-ratio sentence by the gateway); never sent to ChatGPT */
  size?: string
  model?: string
  signal?: AbortSignal
}

export interface GenerateImageResult {
  buffer: Buffer
  mime: string
  model?: string
  durationMs: number
}
