// Gateway addresses and keys from the environment (src/server/env.ts). The only place that reads them; values never
// leave src/server/gateways/** (AGENTS.md rule 5). Framework-free (worker-safe).
import { env, type GeminiGatewayInstance } from "@/server/env"

/** Per-provider timeout of ONE image request (architecture.md §5): ChatGPT 240 s, Gemini 360 s. */
export const GENERATE_TIMEOUT_MS = {
  chatgpt: 240_000,
  gemini: 360_000,
} as const

/** Admin / status calls: short, the settings page must never hang on a dead gateway. */
export const ADMIN_TIMEOUT_MS = 15_000
/** Calls where the gateway talks to OpenAI / Google first (OAuth exchange, cookie reconnect). */
export const SLOW_ADMIN_TIMEOUT_MS = 75_000
/** Probe on page load (status + list). */
export const PROBE_TIMEOUT_MS = 6_000

export interface ChatgptGatewayConfig {
  url: string
  authKey: string | undefined
}

export function chatgptGatewayConfig(): ChatgptGatewayConfig {
  const e = env()
  return {
    url: e.CHATGPT_GATEWAY_URL.replace(/\/+$/, ""),
    authKey: e.CHATGPT_GATEWAY_AUTH_KEY,
  }
}

export function isChatgptGatewayConfigured(): boolean {
  return !!env().CHATGPT_GATEWAY_AUTH_KEY
}

/**
 * The Gemini gateway: ONE container holding every Google account (cookie accounts, gemini-admin.ts). The first entry of
 * GEMINI_GATEWAYS (.env) is used; null when Gemini is not configured.
 */
export function geminiGateway(): GeminiGatewayInstance | null {
  return env().GEMINI_GATEWAYS[0] ?? null
}

export function geminiApiKey(): string | undefined {
  return env().GEMINI_GATEWAY_API_KEY
}

/** Admin login of the Gemini gateways (same for every instance; compose maps the same .env variables). */
export function geminiAdminCreds(): { email: string; password: string } | null {
  const e = env()
  if (!e.GEMINI_GATEWAY_ADMIN_PASSWORD) return null
  return {
    email: e.GEMINI_GATEWAY_ADMIN_EMAIL ?? "admin@example.com",
    password: e.GEMINI_GATEWAY_ADMIN_PASSWORD,
  }
}

/** Internal base URL of the raiw-gateway (SynthID removal). */
export function raiwGatewayUrl(): string {
  return env().RAIW_GATEWAY_URL.replace(/\/+$/, "")
}

/** Public base URL of the Gemini gateway (extension endpoint), when set. */
export function geminiPublicUrl(): string | undefined {
  return env().GEMINI_GATEWAY_PUBLIC_URL
}
