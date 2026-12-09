// First sign-in with a temporary password: the login form hands the password the user JUST typed to the forced
// "Đổi mật khẩu" page, so they do not have to type it a second time. Only when the sign-in answered
// mustChangePassword; kept in sessionStorage (this tab only) for at most a few minutes and removed on first read. The
// server still verifies it (changePasswordAction checks the current password).

const KEY = "gen-image:temp-password-handoff"
const MAX_AGE_MS = 5 * 60_000

interface Handoff {
  p: string
  t: number
}

export function storeTempPasswordHandoff(password: string): void {
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ p: password, t: Date.now() } satisfies Handoff)
    )
  } catch {
    /* storage blocked: the user types it again */
  }
}

/** The handed-over password (once: the entry is removed), or null when there is none or it is too old. */
export function takeTempPasswordHandoff(now = Date.now()): string | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    if (!raw) return null
    const h = JSON.parse(raw) as Partial<Handoff>
    if (typeof h.p !== "string" || typeof h.t !== "number") return null
    if (now - h.t > MAX_AGE_MS || h.t > now) return null
    return h.p
  } catch {
    return null
  }
}
