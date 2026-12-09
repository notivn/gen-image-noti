// CSRF guard for route handlers that change state (uploads): Next checks the Origin of server actions, route
// handlers have to do it themselves. A request without Origin (same-origin GET, curl) is allowed; a browser POST from
// another site carries its Origin and is refused. Behind Caddy the public host arrives as Host / X-Forwarded-Host.
export function isCrossOriginRequest(req: Request): boolean {
  const origin = req.headers.get("origin")
  if (!origin) return false
  let host: string
  try {
    host = new URL(origin).host
  } catch {
    return true
  }
  const allowed = [req.headers.get("x-forwarded-host"), req.headers.get("host")]
  return !allowed.some((h) => h && h.split(",")[0]!.trim() === host)
}
