// Next 16 proxy (formerly middleware): OPTIMISTIC redirect to /login when there is no session cookie.
// Not a security boundary - pages/actions/routes re-check with requireUser()/requireUserForAction().
// The matcher excludes every /api route (each one answers 401/403 itself instead of a redirect), the public auth
// pages, the public share-link pages /s/<token> (+ their image route: they decide access themselves on every request,
// .agents/references/share-links.md), Next internals and static files. Adapted from Ads-Agent-Simple src/proxy.ts (v0.19.0, 9b85898).
import { getSessionCookie } from "better-auth/cookies"
import { NextResponse, type NextRequest } from "next/server"

export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next()
  const url = request.nextUrl.clone()
  const next = `${request.nextUrl.pathname}${request.nextUrl.search}`
  url.pathname = "/login"
  url.search = ""
  if (next !== "/") url.searchParams.set("next", next)
  return NextResponse.redirect(url)
}

export const config = {
  matcher: [
    "/((?!api/|login(?:/|$)|setup(?:/|$)|s/|_next/|brand/|favicon\.ico$|robots\.txt$|.*\.(?:png|jpe?g|gif|svg|ico|webp|avif|txt|xml|webmanifest|css|js|map|woff2?)$).*)",
  ],
}
