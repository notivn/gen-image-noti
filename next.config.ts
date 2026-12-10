// Adapted from Ads-Agent-Simple next.config.ts (v0.19.0, commit 9b85898). Security headers + CSP.
import type { NextConfig } from "next"

const isDev = process.env.NODE_ENV === "development"

// Pragmatic CSP without nonces: Next's inline bootstrap scripts and the theme script need 'unsafe-inline'; React dev
// tooling needs 'unsafe-eval' in development only. Everything else is same-origin. Images: own media route,
// data: (inline previews) and blob: (client-side previews, mask painter, lightbox).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ")

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Content-Security-Policy", value: csp },
  {
    key: "Permissions-Policy",
    // camera=(self): "Chụp ảnh" on phones uses <input capture>, which does not need it, but keep same-origin only
    value: "camera=(self), microphone=(), geolocation=()",
  },
]

// Public share-link pages /s/<token> (+ /s/<token>/image): never indexed, never send the token in a Referer (not even
// same-origin), a CSP without the app's broader allowances (no base URI, no frames, nothing but this origin).
// Listed AFTER the global headers: for the same key the later entry wins (.agents/references/share-links.md).
const shareCsp = [
  "default-src 'none'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ")

const shareHeaders = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet" },
  { key: "Content-Security-Policy", value: shareCsp },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
]

const nextConfig: NextConfig = {
  output: "standalone",
  // Dev only: parallel agents/worktrees can build into their own folder (NEXT_DIST_DIR=.next-<name>)
  // so two `next dev` processes never share one .next. Production always uses .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // `next dev` must not append its own block to AGENTS.md (the repo's agent rules are hand-written)
  agentRules: false,
  // Dev logs print Server Function arguments verbatim (passwords, cookies pasted for Gemini): never allow that.
  logging: { serverFunctions: false },
  images: { unoptimized: true },
  serverExternalPackages: ["pg", "pg-boss", "sharp"],
  experimental: {
    // uploads go through POST /api/uploads (route handler); server actions only carry small JSON
    serverActions: { bodySizeLimit: "1mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/s/:path*", headers: shareHeaders },
    ]
  },
}

export default nextConfig
