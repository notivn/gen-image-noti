// Remove secrets before anything is logged (DB logs, stdout, error messages).
// Ported from Ads-Agent-Simple src/server/audit/redact.ts (v0.19.0, 9b85898), trimmed to the secrets this app can
// meet: gateway keys, ChatGPT access tokens (JWT) and session cookie, Gemini web cookies (__Secure-1PSID...),
// GitHub tokens (UPDATE_GITHUB_TOKEN), passwords, URL userinfo. No `next/*`: the worker bundle imports this module.

/** Exact (normalised: lower case, no "-", "_" or spaces) key names that always hold secrets. */
const SECRET_EXACT = new Set([
  "authorization",
  "proxyauthorization",
  "cookie",
  "setcookie",
  "password",
  "passwd",
  "secret",
  "credential",
  "credentials",
  "privatekey",
  "authcode",
  "authorizationcode",
  "xamzsignature",
  "xamzcredential",
  "xamzsecuritytoken",
  "xgoogsignature",
  "xgoogcredential",
  "signature",
  "sig",
  "xapikey",
  "apikey",
  // Gemini web cookies, cookie jars
  "psid",
  "psidts",
  "secure1psid",
  "secure1psidts",
  "cookies",
])

/** Last word of a key that marks it as a secret (access_token, client_secret, newPassword, secret_key...). */
const SECRET_LAST_WORD = new Set([
  "token",
  "secret",
  "password",
  "passwd",
  "key",
  "signature",
  "credential",
  "credentials",
  "proof",
])

/** Keys that end with a secret-looking word but are not secrets (kept for debugging). */
const NOT_SECRET = new Set([
  "idempotencykey",
  "sortkey",
  "groupkey",
  "objectkey",
  "maxtokens",
  "settingkey",
])

function words(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase())
}

/** true when a property name designates a secret (any casing / separator style). */
export function isSecretKeyName(k: string): boolean {
  const w = words(k)
  if (w.length === 0) return false
  const flat = w.join("")
  if (NOT_SECRET.has(flat)) return false
  if (SECRET_EXACT.has(flat)) return true
  return SECRET_LAST_WORD.has(w[w.length - 1]!)
}

/** query parameters whose values are secrets (signed URLs, OAuth codes, tokens); also a bare form body */
const SECRET_QUERY_PARAM =
  /((?:^|[?&])(?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|[a-z_-]*_token|client_secret|secret|key|api[_-]?key|code|sig|signature|x-amz-signature|x-amz-credential|x-amz-security-token|x-goog-signature|x-goog-credential)=)[^&#\s"']+/gi

/** 40-hex values (heuristic: also commit SHAs / content hashes - not used by containsSecretValue) */
const HEX40_RE = /\b[a-f0-9]{40}\b/g

const VALUE_PATTERNS: [RegExp, string][] = [
  [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    "[redacted-private-key]",
  ],
  [/\bsk-ant-[A-Za-z0-9_-]{8,}/g, "sk-ant-...[redacted]"], // Anthropic keys (before the generic sk-)
  [/\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, "sk-...[redacted]"], // OpenAI-style keys
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi, "Bearer [redacted]"],
  [/\b1\/\/[0-9A-Za-z_-]{20,}/g, "1//...[redacted]"], // Google OAuth refresh token
  [/\bya29\.[0-9A-Za-z_-]{20,}/g, "ya29....[redacted]"], // Google OAuth access token
  [/\b(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]{20,}/g, "gh...[redacted]"], // GitHub tokens (UPDATE_GITHUB_TOKEN)
  [/\bbot\d{5,16}:[A-Za-z0-9_-]+/g, "bot[redacted]"], // bot token in a URL path (/bot<token>/...)
  [
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g,
    "eyJ...[redacted-jwt]",
  ], // JWTs (ChatGPT access tokens)
  [/(__Secure-[0-9A-Za-z]*PSID[A-Za-z]*=)[^;\s"']+/g, "$1[redacted]"], // Google web cookies (Gemini)
  [/\bAIza[0-9A-Za-z_-]{35}/g, "AIza...[redacted]"], // Google API keys
  [HEX40_RE, "[redacted-hex40]"], // 40-hex tokens (heuristic)
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+@/gi, "$1[redacted]@"], // URL userinfo password (postgres://user:pass@host)
  [
    /("(?:client_secret|app_secret|access_token|refresh_token|api_key|password)"\s*:\s*")(?:[^"\\]|\\.)*"/gi,
    '$1[redacted]"',
  ], // secrets inside JSON text (error bodies, serialized requests)
  // JSON text of chatgpt.com/api/auth/session (accessToken, sessionToken), Gemini cookie values
  [
    /("(?:accessToken|refreshToken|sessionToken|idToken|oauthToken|psid|psidts|__Secure-1PSID|__Secure-1PSIDTS)"\s*:\s*")(?:[^"\\]|\\.)*"/g,
    '$1[redacted]"',
  ],
  [/(__Secure-next-auth\.session-token(?:\.\d+)?=)[^;\s"']+/g, "$1[redacted]"], // ChatGPT session cookie
  // share-link token in a path or a URL-encoded ?next= (/s/<43 base64url chars>, src/server/share/token.ts)
  [
    /((?:\/|%2F)s(?:\/|%2F))[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/gi,
    "$1[redacted]",
  ],
  [SECRET_QUERY_PARAM, "$1[redacted]"],
]

/** non-global copies of the secret VALUE patterns, without the 40-hex heuristic (too many false positives) */
const SECRET_VALUE_TESTS: RegExp[] = VALUE_PATTERNS.filter(
  ([re]) => re !== HEX40_RE
).map(([re]) => new RegExp(re.source, re.flags.replace("g", "")))

/** true when a string carries something that looks like a secret (token / key / private key / credentialed URL). */
export function containsSecretValue(s: string): boolean {
  return SECRET_VALUE_TESTS.some((re) => re.test(s))
}

export function redactString(s: string): string {
  return VALUE_PATTERNS.reduce((acc, [re, rep]) => acc.replace(re, rep), s)
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 12) return "[depth-limit]"
  if (typeof value === "string") return redactString(value)
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1))
  if (value instanceof Date) return value.toISOString()
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isSecretKeyName(k)
        ? v === null || v === undefined || v === ""
          ? v
          : "[redacted]"
        : redact(v, depth + 1)
    }
    return out
  }
  return value
}

/**
 * URL safe to log: scheme + host + path; a query string (often a signature) is replaced by "?[redacted]".
 * Non-URL strings are returned redacted.
 */
export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw)
    return `${u.protocol}//${u.host}${redactString(u.pathname)}${u.search ? "?[redacted]" : ""}`
  } catch {
    return redactString(raw)
  }
}
