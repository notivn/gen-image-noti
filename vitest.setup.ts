// Deterministic test secrets (never used outside tests).
process.env.ENCRYPTION_KEYS ??= "1:" + Buffer.alloc(32, 7).toString("base64")
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-0000"
process.env.CHATGPT_GATEWAY_AUTH_KEY ??= Buffer.alloc(32, 3).toString(
  "base64url"
)
process.env.GEMINI_GATEWAY_API_KEY ??= Buffer.alloc(32, 4).toString("base64url")
process.env.APP_TIMEZONE ??= "Asia/Ho_Chi_Minh"
process.env.TZ = "UTC"
