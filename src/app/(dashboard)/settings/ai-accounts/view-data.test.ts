// View data of /settings/ai-accounts: live data merged by gateway ref, expiry computed, gateway-down defaults, and
// which connection types the "Thêm kết nối" chooser offers.
import { describe, expect, it } from "vitest"

import { addAvailability } from "@/components/ai-accounts/availability"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import type {
  AiAccountCard,
  AiGatewaySnapshot,
} from "@/server/services/ai-accounts"

import { buildAiAccountsViewData } from "./view-data"

const base: Omit<AiAccountCard, "id" | "provider" | "gatewayRef"> = {
  label: "x",
  emailHint: null,
  planHint: null,
  status: "active",
  limitedUntil: null,
  enabled: true,
  priority: 100,
  defaultModel: null,
  autoRenew: false,
  accessExpiresAt: null,
  imagesToday: 0,
  lastCheckedAt: null,
  lastError: null,
}
const GACC_A = `gacc_${"a".repeat(24)}`
const GACC_B = `gacc_${"b".repeat(24)}`
const rows: AiAccountCard[] = [
  {
    ...base,
    id: "1",
    provider: "chatgpt",
    gatewayRef: "acct_a",
    accessExpiresAt: "2026-01-01T00:00:00.000Z",
  },
  { ...base, id: "2", provider: "gemini", gatewayRef: GACC_A },
  { ...base, id: "3", provider: "gemini", gatewayRef: GACC_B },
]
const snapshot: AiGatewaySnapshot = {
  fake: false,
  syncedAt: "2026-06-01T00:00:00.000Z",
  chatgpt: {
    configured: true,
    reachable: true,
    error: null,
    imageModels: ["gpt-image-2"],
    gatewayHidesImageChats: false,
    live: {
      acct_a: {
        available: true,
        hasRefreshToken: false,
        statusReason: null,
        quota: { state: "available", remaining: 3, resetAt: null },
      },
    },
  },
  gemini: {
    configured: true,
    adminConfigured: true,
    reachable: true,
    error: null,
    models: ["gemini-pro"],
    live: {
      [GACC_A]: {
        ready: true,
        state: "ready",
        lastError: null,
        hasPsidts: true,
      },
    },
  },
}

describe("buildAiAccountsViewData", () => {
  it("merges live data and computes expiry", () => {
    const d = buildAiAccountsViewData({
      rows,
      snapshot,
      hideImageChats: true,
      actorTwoFactor: true,
      now: new Date("2026-06-01T00:00:00Z"),
    })
    expect(d.accounts[0]!.quota?.remaining).toBe(3)
    expect(d.accounts[0]!.accessExpired).toBe(true)
    expect(d.accounts[1]!.gemini).toEqual({
      ready: true,
      state: "ready",
      lastError: null,
      hasPsidts: true,
    })
    expect(d.accounts[2]!.gemini).toBeNull()
    expect(d.gemini.models).toEqual(["gemini-pro"])
    expect(d.chatgpt.hideImageChatsPending).toBe(true)
    expect(addAvailability(d)).toEqual({ chatgpt: null, gemini: null })
  })

  it("gateway snapshot missing -> nothing reachable, nothing addable", () => {
    const d = buildAiAccountsViewData({
      rows,
      snapshot: null,
      hideImageChats: true,
      actorTwoFactor: false,
      now: new Date(),
    })
    expect(d.chatgpt).toMatchObject({ configured: false, reachable: false })
    expect(d.gemini).toMatchObject({ configured: false, reachable: false })
    expect(d.accounts.every((a) => a.quota === null && !a.gemini)).toBe(true)
    expect(addAvailability(d)).toEqual({
      chatgpt: t.connect.unavailable,
      gemini: t.connect.unavailable,
    })
  })
})

describe("addAvailability", () => {
  const d = buildAiAccountsViewData({
    rows: [],
    snapshot,
    hideImageChats: true,
    actorTwoFactor: false,
    now: new Date(),
  })

  it("gateway down -> 'mất kết nối'; admin password missing -> 'chưa bật'", () => {
    expect(
      addAvailability({
        ...d,
        chatgpt: { ...d.chatgpt, reachable: false },
        gemini: { ...d.gemini, adminConfigured: false },
      })
    ).toEqual({
      chatgpt: t.connect.unavailableDown,
      gemini: t.connect.unavailable,
    })
    expect(
      addAvailability({ ...d, gemini: { ...d.gemini, reachable: false } })
        .gemini
    ).toBe(t.connect.unavailableDown)
  })

  it("fake mode offers both", () => {
    expect(
      addAvailability({
        ...d,
        fake: true,
        chatgpt: { ...d.chatgpt, configured: false },
      })
    ).toEqual({ chatgpt: null, gemini: null })
  })
})
