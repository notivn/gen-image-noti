// Runtime environment, validated with zod (architecture.md §8; variable names are a contract with .env.example and the
// compose files). Read lazily so `next build` does not need secrets. Never import from client components.
// No `next/*`, no `server-only`: the worker / CLI bundles import this module.
//
// Two views:
//   env()    - variables of BOTH web and worker.
//   webEnv() - env() + the web-only auth variables: BETTER_AUTH_SECRET, SETUP_TOKEN...
// Adapted from Ads-Agent-Simple src/server/env.ts (v0.19.0): Ads-only variables removed, gateway variables added.
import path from "node:path"

import { z } from "zod"

/** Minimum length of SETUP_TOKEN when set. Shorter = guessable. */
export const SETUP_TOKEN_MIN_LENGTH = 24

/** Minimum length of generated secrets (32 random bytes -> 43-44 chars base64). */
export const SECRET_MIN_LENGTH = 32

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

/** Production must serve auth over HTTPS (Secure cookies); loopback is allowed for local smoke tests. */
export function isAcceptableAuthUrl(
  url: string,
  nodeEnv: string | undefined
): boolean {
  if (nodeEnv !== "production") return true
  try {
    const u = new URL(url)
    return (
      u.protocol === "https:" ||
      (u.protocol === "http:" && LOOPBACK_HOSTS.has(u.hostname))
    )
  } catch {
    return false
  }
}

/** http(s) URL without user/password, query or fragment (internal service address). */
export function isSafeServiceUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return (
      (u.protocol === "http:" || u.protocol === "https:") &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    )
  } catch {
    return false
  }
}

/** Empty string / whitespace -> undefined (compose passes `${VAR:-}` as ""). */
const optionalTrimmed = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined))

const serviceUrl = (name: string) =>
  z
    .string()
    .trim()
    .refine(isSafeServiceUrl, {
      message: `${name} phải là địa chỉ http(s):// nội bộ, không kèm user/mật khẩu hay query`,
    })

/** optional shared secret of a gateway (empty = gateway not configured) */
const optionalSecret = (name: string) =>
  optionalTrimmed.refine((v) => !v || v.length >= SECRET_MIN_LENGTH, {
    message: `${name} phải dài ít nhất ${SECRET_MIN_LENGTH} ký tự`,
  })

/** "1", "true", "yes", "on" (any case) -> true; anything else -> false */
/** integer variable; an empty value (KEY= in .env) means "use the default" */
const intEnv = (min: number, max: number, def: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.number().int().min(min).max(max).default(def)
  )

const flag = z
  .string()
  .optional()
  .transform((v) => /^(1|true|yes|on)$/i.test(v?.trim() ?? ""))

/** "true" unless explicitly "0" / "false" / "no" / "off" */
const flagDefaultOn = z
  .string()
  .optional()
  .transform((v) => !/^(0|false|no|off)$/i.test(v?.trim() ?? ""))

export interface GeminiGatewayInstance {
  /** instance name = ai_accounts.gateway_ref, e.g. "gemini-1" */
  name: string
  /** internal base URL, e.g. http://gemini-gateway:22222 */
  url: string
}

const INSTANCE_NAME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/

/**
 * GEMINI_GATEWAYS="gemini-1=http://gemini-gateway:22222,gemini-2=http://gemini-gateway-2:22222".
 * Throws a Vietnamese message on a malformed entry or a duplicate name. Empty / unset = no Gemini instance.
 */
export function parseGeminiGateways(
  raw: string | undefined | null
): GeminiGatewayInstance[] {
  const text = (raw ?? "").trim()
  if (!text) return []
  const seen = new Set<string>()
  return text.split(",").map((part) => {
    const entry = part.trim()
    const eq = entry.indexOf("=")
    if (eq <= 0)
      throw new Error(
        `GEMINI_GATEWAYS: mục "${entry}" phải có dạng tên=http://địa-chỉ`
      )
    const name = entry.slice(0, eq).trim()
    const url = entry
      .slice(eq + 1)
      .trim()
      .replace(/\/+$/, "")
    if (!INSTANCE_NAME_RE.test(name))
      throw new Error(
        `GEMINI_GATEWAYS: tên "${name}" chỉ gồm chữ thường, số và dấu "-" (tối đa 40 ký tự)`
      )
    if (!isSafeServiceUrl(url))
      throw new Error(
        `GEMINI_GATEWAYS: địa chỉ của "${name}" phải là http(s):// nội bộ, không kèm user/mật khẩu hay query`
      )
    if (seen.has(name)) throw new Error(`GEMINI_GATEWAYS: tên "${name}" bị lặp`)
    seen.add(name)
    return { name, url }
  })
}

const geminiGatewaysVar = z
  .string()
  .optional()
  .transform((v, ctx) => {
    try {
      return parseGeminiGateways(v)
    } catch (e) {
      ctx.addIssue({ code: "custom", message: (e as Error).message })
      return z.NEVER
    }
  })

/** Variables shared by web and worker. */
const runtimeSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_DOMAIN: z.string().min(1).default("localhost"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL chưa được cấu hình"),
  /** "1:<base64 32 bytes>[,2:<...>]" - reserved for the few secrets the app itself may keep (no secret-box yet) */
  ENCRYPTION_KEYS: optionalTrimmed,
  APP_TIMEZONE: z.string().min(1).default("Asia/Ho_Chi_Minh"),
  /** media volume; dev default ./data/media (resolved against the working directory) */
  MEDIA_DIR: optionalTrimmed,
  /** tag of the running image (written by the updater); unset when running from source */
  APP_VERSION: optionalTrimmed,
  /** GitHub repo of releases (open question #2) */
  UPDATE_REPO: optionalTrimmed,
  /** worker only: the web never asks GitHub itself */
  UPDATE_GITHUB_TOKEN: optionalTrimmed,
  APP_IMAGE: optionalTrimmed,
  HOST_PROJECT_DIR: optionalTrimmed,
  BACKUP_KEEP_DAYS: intEnv(1, 3650, 14),

  // ---- AI gateways (architecture.md §2, §8) -------------------------------------------------------------------
  /** GATEWAY_FAKE=1: never call a real gateway (tests, e2e, demos) - src/server/gateways/fake.ts answers */
  GATEWAY_FAKE: flag,
  CHATGPT_GATEWAY_URL: serviceUrl("CHATGPT_GATEWAY_URL").default(
    "http://chatgpt-gateway:80"
  ),
  CHATGPT_GATEWAY_AUTH_KEY: optionalSecret("CHATGPT_GATEWAY_AUTH_KEY"),
  CHATGPT_GATEWAY_HOST_PORT: optionalTrimmed,
  GEMINI_GATEWAYS: geminiGatewaysVar,
  GEMINI_GATEWAY_API_KEY: optionalSecret("GEMINI_GATEWAY_API_KEY"),
  GEMINI_GATEWAY_ADMIN_EMAIL: optionalTrimmed,
  GEMINI_GATEWAY_ADMIN_PASSWORD: optionalTrimmed,
  GEMINI_GATEWAY_PUBLIC_URL: optionalTrimmed,
  GEMINI_GATEWAY_HOST_PORT: optionalTrimmed,
  /** Gemini: run every image in a temporary chat (default on) */
  GEMINI_IMAGE_TEMPORARY: flagDefaultOn,

  // ---- RAIW gateway (invisible watermark removal, research) --------------------------------------------------
  /** internal base URL of the raiw-gateway container */
  RAIW_GATEWAY_URL: serviceUrl("RAIW_GATEWAY_URL").default(
    "http://raiw-gateway:8000"
  ),
  RAIW_GATEWAY_API_KEY: optionalSecret("RAIW_GATEWAY_API_KEY"),
  RAIW_GATEWAY_HOST_PORT: optionalTrimmed,

  DB_POOL_MAX: intEnv(1, 100, 10),
  APP_PROCESS_NAME: optionalTrimmed,
})

/** Web-only variables. */
const webOnlySchema = z.object({
  BETTER_AUTH_URL: z.url().default("http://localhost:3100"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(
      SECRET_MIN_LENGTH,
      `BETTER_AUTH_SECRET phải dài ít nhất ${SECRET_MIN_LENGTH} ký tự`
    ),
  SETUP_TOKEN: z
    .string()
    .optional()
    .refine(
      (v) => !v || v.trim() === "" || v.trim().length >= SETUP_TOKEN_MIN_LENGTH,
      {
        message: `SETUP_TOKEN phải dài ít nhất ${SETUP_TOKEN_MIN_LENGTH} ký tự (sinh bằng: openssl rand -base64 24)`,
      }
    ),
  /** comma-separated extra origins accepted by Better Auth (e.g. a second domain) */
  BETTER_AUTH_TRUSTED_ORIGINS: optionalTrimmed,
})

const webSchema = runtimeSchema
  .extend(webOnlySchema.shape)
  .superRefine((v, ctx) => {
    if (!isAcceptableAuthUrl(v.BETTER_AUTH_URL, v.NODE_ENV)) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_URL"],
        message:
          "Production bắt buộc BETTER_AUTH_URL dạng https:// (cookie Secure, Caddy cấp HTTPS)",
      })
    }
  })

export type Env = z.infer<typeof runtimeSchema>
export type WebEnv = z.infer<typeof webSchema>

let cachedRuntime: Env | undefined
let cachedWeb: WebEnv | undefined

function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n")
}

/** Validate a runtime (web + worker) environment object (tests, startup). */
export function parseEnv(source: Record<string, string | undefined>) {
  return runtimeSchema.safeParse(source)
}

/** Validate a web environment object (tests, startup of the web process). */
export function parseWebEnv(source: Record<string, string | undefined>) {
  return webSchema.safeParse(source)
}

/** .env.example ships `change-me` as the PostgreSQL password: warn (do not refuse). */
export function hasSamplePostgresPassword(databaseUrl: string): boolean {
  return databaseUrl.includes(":change-me@")
}

/** Variables available in web AND worker. */
export function env(): Env {
  if (cachedRuntime) return cachedRuntime
  const parsed = parseEnv(process.env)
  if (!parsed.success) {
    throw new Error(
      `Cấu hình môi trường không hợp lệ:\n${formatIssues(parsed.error.issues)}`
    )
  }
  cachedRuntime = parsed.data
  if (hasSamplePostgresPassword(cachedRuntime.DATABASE_URL)) {
    console.warn(
      "[env] CẢNH BÁO: Mật khẩu PostgreSQL đang là giá trị mẫu change-me - đổi ngay"
    )
  }
  return cachedRuntime
}

/** Variables only the worker / updater may hold: the GitHub token of the update check. */
export const WORKER_ONLY_SECRETS = ["UPDATE_GITHUB_TOKEN"] as const

/** Remove the worker-only secrets from an environment object (the web's process.env at start-up). */
export function dropWorkerOnlySecrets(
  source: Record<string, string | undefined>
): void {
  for (const k of WORKER_ONLY_SECRETS) delete source[k]
}

/** Web process only (auth secret, setup token...). Never call from worker code. */
export function webEnv(): WebEnv {
  if (cachedWeb) return cachedWeb
  dropWorkerOnlySecrets(process.env)
  cachedRuntime = undefined
  const parsed = parseWebEnv(process.env)
  if (!parsed.success) {
    throw new Error(
      `Cấu hình môi trường không hợp lệ:\n${formatIssues(parsed.error.issues)}`
    )
  }
  cachedWeb = parsed.data
  env()
  return cachedWeb
}

/** GATEWAY_FAKE=1: gateways are simulated (no network call). */
export function isGatewayFake(): boolean {
  return env().GATEWAY_FAKE
}

/** Configured Gemini gateway instances (GEMINI_GATEWAYS). */
export function geminiGateways(): GeminiGatewayInstance[] {
  return env().GEMINI_GATEWAYS
}

/** Absolute media directory: MEDIA_DIR, else ./data/media under the working directory (dev). */
export function mediaDir(): string {
  const configured = env().MEDIA_DIR
  // turbopackIgnore: runtime path (MEDIA_DIR volume), not a build input - keeps the output trace small
  return path.resolve(
    /*turbopackIgnore: true*/ configured ??
      path.join(process.cwd(), "data", "media")
  )
}

/**
 * Public base URL without trailing slash. Web: BETTER_AUTH_URL; worker (no BETTER_AUTH_URL): https://<APP_DOMAIN>
 * (http for localhost in dev).
 */
export function appBaseUrl(): string {
  const fromAuth = process.env.BETTER_AUTH_URL?.trim()
  if (fromAuth) return fromAuth.replace(/\/+$/, "")
  const domain = env().APP_DOMAIN
  const local = domain === "localhost" || domain.startsWith("localhost:")
  return `${local ? "http" : "https"}://${domain}`
}

export function isProduction() {
  return process.env.NODE_ENV === "production"
}

/** Test helper: forget the cached values (vitest stubs process.env between cases). */
export function resetEnvCacheForTests() {
  cachedRuntime = undefined
  cachedWeb = undefined
}
