// guideProgress (DB): stars are per viewer (only active templates count). Shared counts (characters, templates...)
// depend on what other test files inserted, so only their shape is checked. Unique ids: shares the test database.
import { randomUUID } from "node:crypto"
import { inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db } from "@/server/db"
import { promptTemplateStars, promptTemplates, user } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import { guideProgress } from "./guide-progress"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const meId = `guide-me-${tag}`
const otherId = `guide-oth-${tag}`
const templateIds: string[] = []

describe.skipIf(!hasDb)("guideProgress (DB)", () => {
  beforeAll(async () => {
    await db.insert(user).values(
      [meId, otherId].map((id) => ({
        id,
        name: id,
        email: `${id}@test.local`,
        emailVerified: true,
      }))
    )
    const rows = await db
      .insert(promptTemplates)
      .values(
        [true, false].map((active, i) => ({
          mode: "feedback" as const,
          name: `Guide ${tag} ${i}`,
          body: "Guide test prompt body.",
          active,
        }))
      )
      .returning({ id: promptTemplates.id })
    templateIds.push(...rows.map((r) => r.id))
    await db.insert(promptTemplateStars).values([
      { userId: meId, templateId: templateIds[0]! },
      // a star on a disabled template does not count
      { userId: meId, templateId: templateIds[1]! },
      { userId: otherId, templateId: templateIds[0]! },
    ])
  })

  afterAll(async () => {
    await db
      .delete(promptTemplates)
      .where(inArray(promptTemplates.id, templateIds))
    await db.delete(user).where(inArray(user.id, [meId, otherId]))
  })

  it("đếm sao theo từng người, bỏ mẫu đang tắt; lô của chính người xem", async () => {
    const me = await guideProgress({ id: meId })
    expect(me.starred).toBe(1)
    expect(me.batches).toBe(0)
    for (const v of Object.values(me)) expect(Number.isInteger(v)).toBe(true)
    expect(me.templates).toBeGreaterThanOrEqual(1)
    const nobody = await guideProgress({ id: `guide-none-${tag}` })
    expect(nobody.starred).toBe(0)
  })
})
