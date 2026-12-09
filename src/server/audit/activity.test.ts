import { describe, expect, it } from "vitest"

import type { DbOrTx } from "@/server/db"
import { activityLog } from "@/server/db/schema"

import {
  actorOf,
  CLI_ACTOR,
  logActivity,
  requestMetaFromHeaders,
} from "./activity"

/** fake transaction: records the table + values of each insert */
function fakeTx() {
  const inserts: { table: unknown; values: Record<string, unknown> }[] = []
  const tx = {
    insert: (table: unknown) => ({
      values: async (values: Record<string, unknown>) => {
        inserts.push({ table, values })
      },
    }),
  } as unknown as DbOrTx
  return { tx, inserts }
}

describe("logActivity", () => {
  it("ghi đúng 1 dòng activity_log vào transaction được truyền vào", async () => {
    const { tx, inserts } = fakeTx()
    await logActivity(tx, {
      actor: actorOf({ id: "u1", email: "a@congty.vn", role: "admin" }),
      action: "prompt_template.update",
      target: { type: "prompt_template", id: "t1", label: "Mẫu feedback" },
      metadata: { before: { defaultCount: 4 }, after: { defaultCount: 6 } },
      ip: "203.0.113.7",
      userAgent: "vitest",
    })
    expect(inserts).toHaveLength(1)
    expect(inserts[0]!.table).toBe(activityLog)
    expect(inserts[0]!.values).toMatchObject({
      actorId: "u1",
      actorEmail: "a@congty.vn",
      actorRole: "admin",
      action: "prompt_template.update",
      targetType: "prompt_template",
      targetId: "t1",
      targetLabel: "Mẫu feedback",
      status: "success",
      ip: "203.0.113.7",
      userAgent: "vitest",
      metadata: {
        before: { defaultCount: 4 },
        after: { defaultCount: 6 },
      },
    })
  })

  it("che bí mật trong metadata trước khi ghi (cookie Gemini, api_key)", async () => {
    const { tx, inserts } = fakeTx()
    const cookie = `__Secure-1PSID=g.a000${"k".repeat(40)}`
    await logActivity(tx, {
      actor: CLI_ACTOR,
      action: "ai_account.create",
      metadata: {
        note: `pasted ${cookie}`,
        api_key: "sk-ant-api03-secretsecretsecret",
      },
    })
    const json = JSON.stringify(inserts[0]!.values.metadata)
    expect(json).not.toContain("k".repeat(40))
    expect(json).not.toContain("secretsecretsecret")
    expect(inserts[0]!.values.actorRole).toBe("cli")
    expect(inserts[0]!.values.ip).toBeNull()
  })

  it("cắt metadata quá 16 KB", async () => {
    const { tx, inserts } = fakeTx()
    await logActivity(tx, {
      actor: CLI_ACTOR,
      action: "settings.update",
      metadata: { blob: "x".repeat(40_000) },
    })
    expect(inserts[0]!.values.metadata).toMatchObject({ _truncated: true })
  })
})

describe("requestMetaFromHeaders", () => {
  it("chỉ tin hop đầu của X-Forwarded-For, bỏ X-Real-IP", () => {
    const h = new Headers({
      "x-forwarded-for": "198.51.100.4, 10.0.0.1",
      "x-real-ip": "1.2.3.4",
      "user-agent": "Mozilla/5.0",
    })
    expect(requestMetaFromHeaders(h)).toEqual({
      ip: "198.51.100.4",
      userAgent: "Mozilla/5.0",
    })
    expect(requestMetaFromHeaders(null)).toEqual({ ip: null, userAgent: null })
    expect(
      requestMetaFromHeaders(new Headers({ "x-forwarded-for": "fe80::1%eth0" }))
        .ip
    ).not.toContain("%")
  })
})
