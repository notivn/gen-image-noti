// Tài khoản -> Phiên đăng nhập: the current device is labelled, IPs are shown shortened, unknown IPs say so.
// Adapted from Ads-Agent-Simple sessions-card.test.tsx (v0.19.0; the Telegram label case does not apply here).
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }))

import { account } from "@/lib/i18n/vi/account"

import { SessionsCard, type AccountSession } from "./sessions-card"

const session = (o: Partial<AccountSession>): AccountSession => ({
  id: "s1",
  device: "Chrome trên Windows",
  ip: "203.0.113.5",
  createdAt: "2026-11-20T00:00:00.000Z",
  lastActiveAt: "2026-11-20T01:00:00.000Z",
  current: false,
  ...o,
})
const noop = async () => ({ ok: true as const, data: undefined })

describe("SessionsCard", () => {
  it("marks the current device exactly once", () => {
    const html = renderToStaticMarkup(
      <SessionsCard
        sessions={[
          session({ id: "a", current: true }),
          session({ id: "b", device: "Safari trên iOS" }),
        ]}
        revokeOne={noop}
        revokeOthers={noop}
      />
    )
    expect(html.split(account.sessions.current)).toHaveLength(2)
    expect(html).toContain("203.0.113.5")
  })

  it("says the IP is unknown for an all-zero address", () => {
    const html = renderToStaticMarkup(
      <SessionsCard
        sessions={[session({ id: "a", current: true, ip: "0:0:0:0:0:0:0:0" })]}
        revokeOne={noop}
        revokeOthers={noop}
      />
    )
    expect(html).toContain(account.sessions.unknownIp)
  })
})
