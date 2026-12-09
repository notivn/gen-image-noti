// Translate chatgpt2api / Gemini gateway messages (Chinese, English, or the gateway's build-time Vietnamese from
// gateway/chatgpt/i18n/backend-zh-vi.json) into Vietnamese before they reach the UI, and strip anything that looks like a
// secret. Ported from giapducthang/topskill b958cc7 `src/lib/gateway-zh.ts` (translateGatewayError) and the admin rules of
// `src/server/chatgpt-gateway-admin.ts` (gatewayMessageVi), extended with the image-path messages of chatgpt2api 3.2.2
// (`services/image_failure.py`, `api/image_inputs.py`) and the Gemini gateway (`app/providers/gemini.py`, `app/edits.py`).
// Rule: unknown text containing Han characters never reaches the UI (generic Vietnamese sentence instead).
// Framework-free (worker-safe).
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import { redactString } from "@/server/audit/redact"

import type { GatewayErrorCode } from "./errors"

const g = t.gatewayText

interface Rule {
  re: RegExp
  text: string
  /** classification hint when the HTTP status alone is ambiguous */
  code?: GatewayErrorCode
}

/** Ordered: the first match wins. Patterns are specific enough not to hit the app's own Vietnamese messages. */
const RULES: Rule[] = [
  // ---- auth key of the app (401 of require_identity) ----
  {
    re: /密钥无效|invalid_api_key|Invalid API key|Khóa API không hợp lệ/i,
    text: g.badKey,
    code: "GATEWAY_UNAVAILABLE",
  },
  {
    re: /需要管理员|Cần quyền quản trị/,
    text: g.needAdmin,
    code: "GATEWAY_UNAVAILABLE",
  },
  // ---- content filter (services/content_filter.py) ----
  {
    re: /检测到敏感词|Phát hiện từ nhạy cảm/,
    text: g.sensitive,
    code: "content_policy",
  },
  {
    re: /审核未通过|Kiểm duyệt AI không đạt/,
    text: g.reviewFailed,
    code: "content_policy",
  },
  {
    re: /审核服务暂时不可用|kiểm duyệt AI tạm thời không khả dụng/i,
    text: g.reviewDown,
    code: "busy",
  },
  // ---- OAuth login (services/oauth_login_service.py) ----
  { re: /会话已过期或不存在/, text: g.sessionExpired, code: "bad_request" },
  { re: /state 不匹配/, text: g.stateMismatch, code: "bad_request" },
  { re: /没有 code|缺少 code/, text: g.noCode, code: "bad_request" },
  { re: /未携带 state/, text: g.noState, code: "bad_request" },
  { re: /无法解析 callback/, text: g.badCallback, code: "bad_request" },
  { re: /拒绝换 token/, text: g.exchangeRejected, code: "bad_request" },
  { re: /没有返回 refresh_token/, text: g.noRefresh, code: "bad_request" },
  { re: /换 token 网络异常/, text: g.exchangeNetwork, code: "busy" },
  { re: /access_token 为空/, text: g.emptyAccess, code: "bad_request" },
  // ---- account admin ----
  {
    re: /account not found|no valid accounts selected|账号不存在/i,
    text: g.accountNotFound,
    code: "bad_request",
  },
  { re: /tokens is required/i, text: g.tokensRequired, code: "bad_request" },
  {
    re: /already belongs to another account/i,
    text: g.tokenOtherAccount,
    code: "bad_request",
  },
  {
    re: /refresh token is missing|refresh_token_missing/i,
    text: g.refreshMissing,
    code: "auth_failed",
  },
  {
    re: /refresh token is invalid|refresh_token_invalid/i,
    text: g.refreshInvalid,
    code: "auth_failed",
  },
  {
    re: /access token refresh failed|account deletion failed|账号操作失败/i,
    text: g.operationFailed,
    code: "internal",
  },
  // ---- image path (services/image_failure.py public messages + pool) ----
  {
    re: /没有可用|无可用账号|账号池为空|no available account/i,
    text: g.noAccount,
    code: "usage_limit",
  },
  {
    re: /No image generation quota|额度|限流|quota/i,
    text: g.quota,
    code: "usage_limit",
  },
  {
    re: /Image generation timed out|超时|timed out/i,
    text: g.timeout,
    code: "timeout",
  },
  { re: /需要.*Plus|需要.*会员/, text: g.needPlus, code: "bad_request" },
  {
    re: /image generation tool encountered an error/i,
    text: g.toolError,
    code: "internal",
  },
  {
    re: /prompt is required|prompt rỗng/i,
    text: g.promptRequired,
    code: "bad_request",
  },
  {
    re: /exceeds \d+MB limit|vượt quá \d+ MB|Request quá lớn/i,
    text: g.imageTooLarge,
    code: "bad_request",
  },
  {
    re: /image file is empty|invalid base64 image|image is required|image file or image_url is required|không phải PNG, JPEG hoặc WebP|Ảnh tham chiếu thứ \d+ rỗng/i,
    text: g.imageInvalid,
    code: "bad_request",
  },
  // ---- Gemini gateway (Vietnamese details) ----
  { re: /Gemini không trả về/, text: g.geminiNoImage, code: "no_image" },
  { re: /Gemini client chưa sẵn sàng/, text: g.geminiNotReady, code: "busy" },
  {
    re: /Cookie Gemini không hợp lệ|UNAUTHENTICATED|cookies have expired/i,
    text: g.geminiCookie,
    code: "auth_failed",
  },
  { re: /đang bận \(một lượt khác/, text: g.geminiBusy, code: "busy" },
]

const HAN = /[㐀-鿿豈-﫿]/

/** Remove anything that looks like a token (JWT, long base64/hex) and cap the length. */
export function redactSecrets(text: string, max = 300): string {
  return redactString(text)
    .replace(/eyJ[\w-]*\.[\w-]+\.[\w-]*/g, "[token]")
    .replace(/[A-Za-z0-9_\-+/=]{40,}/g, "[ẩn]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
}

export interface TranslatedMessage {
  /** Vietnamese, safe to show */
  text: string
  /** a rule matched (text is a curated sentence) */
  matched: boolean
  code?: GatewayErrorCode
}

/**
 * Gateway message -> Vietnamese. Known pattern -> curated sentence (+ classification hint). Unknown text with Han
 * characters -> generic sentence. Other unknown text (English / Vietnamese detail) -> redacted original.
 */
export function translateGatewayMessage(raw: unknown): TranslatedMessage {
  const msg = typeof raw === "string" ? raw.trim() : ""
  if (!msg) return { text: "", matched: false }
  for (const rule of RULES) {
    if (rule.re.test(msg))
      return { text: rule.text, matched: true, code: rule.code }
  }
  if (HAN.test(msg)) return { text: g.generic, matched: false }
  return { text: redactSecrets(msg), matched: false }
}

/** topskill-compatible helper: Vietnamese sentence (or the redacted original when unknown and not Chinese). */
export function translateGatewayError(raw: string): string {
  return translateGatewayMessage(raw).text
}
