// View data of /settings/ai-accounts: live data merged by gateway ref, expiry computed, gateway-down defaults.
import { describe, expect, it } from "vitest"

import type {
  AiAccountCard,
  AiGatewaySnapshot,
} from "@/server/services/ai-accounts"

import { buildAiAccountsViewData, canAddChatgpt } from "./view-data"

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
const rows: AiAccountCard[] = [
  {
    ...base,
    id: "1",
    provider: "chatgpt",
    gatewayRef: "acct_a",
    accessExpiresAt: "2026-01-01T00:00:00.000Z",
  },
  { ...base, id: "2", provider: "gemini", gatewayRef: "gemini-1" },
  { ...base, id: "3", provider: "gemini", gatewayRef: "gemini-old" },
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
    instances: [
      {
        name: "gemini-1",
        reachable: true,
        ready: true,
        models: ["gemini-pro"],
        hasCookie: true,
        lastError: null,
        defaultModel: null,
        adminConfigured: true,
      },
    ],
  },
}

describe("buildAiAccountsViewData", () => {
  it("merges live data and computes expiry", () => {
    const d = buildAiAccountsViewData({
      rows,
      snapshot,
      hideImageChats: true,
      geminiExtension: false,
      actorTwoFactor: true,
      now: new Date("2026-06-01T00:00:00Z"),
    })
    expect(d.accounts[0]!.quota?.remaining).toBe(3)
    expect(d.accounts[0]!.accessExpired).toBe(true)
    expect(d.accounts[1]!.gemini?.models).toEqual(["gemini-pro"])
    expect(d.accounts[2]!.gemini).toBeNull()
    expect(d.chatgpt.hideImageChatsPending).toBe(true)
    expect(canAddChatgpt(d)).toBe(true)
  })

  it("gateway snapshot missing -> nothing reachable", () => {
    const d = buildAiAccountsViewData({
      rows,
      snapshot: null,
      hideImageChats: true,
      geminiExtension: false,
      actorTwoFactor: false,
      now: new Date(),
    })
    expect(d.chatgpt).toMatchObject({ configured: false, reachable: false })
    expect(d.accounts.every((a) => a.quota === null)).toBe(true)
    expect(canAddChatgpt(d)).toBe(false)
  })
})
