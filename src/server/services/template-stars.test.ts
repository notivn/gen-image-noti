// Starred prompt templates (DB): per user, idempotent, unknown template refused, and getStudioData lists the viewer's
// starred templates first (other users' stars do not count). Unique ids so the file can share the test database.
import { randomUUID } from "node:crypto"
import { inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import { promptTemplates, user } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { getStudioData } from "@/server/generation/studio-data"

import { listStarredTemplateIds, setTemplateStar } from "./template-stars"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const meId = `star-me-${tag}`
const otherId = `star-oth-${tag}`
const templateIds: string[] = []

async function template(name: string, sort: number) {
  const [row] = await db
    .insert(promptTemplates)
    .values({
      mode: "feedback",
      name: `${name} ${tag}`,
      body: "Star test prompt body.",
      sort,
    })
    .returning({ id: promptTemplates.id })
  templateIds.push(row!.id)
  return row!.id
}

describe.skipIf(!hasDb)("template stars (DB)", () => {
  beforeAll(async () => {
    await db.insert(user).values(
      [meId, otherId].map((id) => ({
        id,
        name: id,
        email: `${id}@test.local`,
        role: "staff" as const,
      }))
    )
  })

  afterAll(async () => {
    if (!hasDb) return
    if (templateIds.length)
      await db
        .delete(promptTemplates)
        .where(inArray(promptTemplates.id, templateIds))
    await db.delete(user).where(inArray(user.id, [meId, otherId]))
  })

  it("stars per user, idempotent; unstar; unknown template is refused", async () => {
    const a = await template("Sao A", 0)
    expect(await withTx((tx) => setTemplateStar(tx, meId, a, true))).toBe(true)
    expect(await withTx((tx) => setTemplateStar(tx, meId, a, true))).toBe(true)
    expect([...(await listStarredTemplateIds(meId))]).toEqual([a])
    expect((await listStarredTemplateIds(otherId)).size).toBe(0)

    expect(await withTx((tx) => setTemplateStar(tx, meId, a, false))).toBe(true)
    expect((await listStarredTemplateIds(meId)).size).toBe(0)

    expect(
      await withTx((tx) => setTemplateStar(tx, meId, randomUUID(), true))
    ).toBe(false)
  })

  it("getStudioData lists the viewer's starred templates first", async () => {
    const last = await template("Sao cuối", 999_999)
    await withTx((tx) => setTemplateStar(tx, meId, last, true))

    const mine = await getStudioData({ id: meId, role: "staff" })
    expect(mine.templates[0]).toMatchObject({ id: last, starred: true })
    expect(mine.templates.filter((t) => t.starred)).toHaveLength(1)

    const theirs = await getStudioData({ id: otherId, role: "staff" })
    const row = theirs.templates.find((t) => t.id === last)
    expect(row?.starred).toBe(false)
    expect(theirs.templates[0]?.id).not.toBe(last)
  })
})
