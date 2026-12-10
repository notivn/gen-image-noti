// Prompt template service (DB): revision history on save / restore, no-op saves, baseline revision, duplicate,
// delete vs archive. Uses unique names so it can share the test database with other files.
import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ActivityActor } from "@/server/audit/activity"
import { db, withTx } from "@/server/db"
import {
  activityLog,
  generationBatches,
  promptTemplateRevisions,
  promptTemplates,
  user,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import type { PromptTemplateInput } from "@/lib/schemas/assets"

import {
  contentChanged,
  createPromptTemplate,
  deletePromptTemplate,
  duplicatePromptTemplate,
  getPromptTemplate,
  listPromptTemplateItems,
  listPromptTemplateRevisions,
  restorePromptTemplateRevision,
  setPromptTemplateActive,
  updatePromptTemplate,
} from "./prompt-templates"

describe("contentChanged", () => {
  it("compares body and the ordered variation list only", () => {
    const a = { body: "x", variations: ["1", "2"] }
    expect(contentChanged(a, { body: "x", variations: ["1", "2"] })).toBe(false)
    expect(contentChanged(a, { body: "y", variations: ["1", "2"] })).toBe(true)
    expect(contentChanged(a, { body: "x", variations: ["2", "1"] })).toBe(true)
    expect(contentChanged(a, { body: "x", variations: ["1"] })).toBe(true)
  })
})

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const adminId = `tpl-adm-${tag}`
const actor: ActivityActor = {
  id: adminId,
  email: `${adminId}@test.local`,
  role: "admin",
}
const created: string[] = []

const input = (
  patch: Partial<PromptTemplateInput> = {}
): PromptTemplateInput => ({
  name: `Mẫu thử ${tag}`,
  description: "mô tả",
  mode: "feedback",
  body: "A realistic smartphone photo of the product, version one.",
  variations: ["close-up", "on a desk"],
  tags: [],
  defaultCount: 4,
  defaultAspect: "4:5",
  providerPref: "auto",
  active: true,
  ...patch,
})

async function revisionCount(id: string) {
  return (await listPromptTemplateRevisions(id)).length
}

describe.skipIf(!hasDb)("prompt template service (DB)", () => {
  beforeAll(async () => {
    await db.insert(user).values({
      id: adminId,
      name: "Admin thử",
      email: actor.email!,
      role: "admin",
    })
  })

  afterAll(async () => {
    if (!hasDb) return
    if (created.length) {
      await db
        .delete(generationBatches)
        .where(inArray(generationBatches.templateId, created))
      await db
        .delete(promptTemplates)
        .where(inArray(promptTemplates.id, created))
    }
    await db.delete(activityLog).where(eq(activityLog.actorId, adminId))
    await db.delete(user).where(eq(user.id, adminId))
  })

  it("create writes the template + its first revision + an activity row", async () => {
    const { id } = await withTx((tx) =>
      createPromptTemplate(tx, input(), actor)
    )
    created.push(id)
    const tpl = await getPromptTemplate(id)
    expect(tpl?.updatedByName).toBe("Admin thử")
    const revs = await listPromptTemplateRevisions(id)
    expect(revs).toHaveLength(1)
    expect(revs[0]).toMatchObject({
      body: input().body,
      variations: input().variations,
    })
    const logs = await db
      .select()
      .from(activityLog)
      .where(eq(activityLog.targetId, id))
    expect(logs.map((l) => l.action)).toEqual(["prompt_template.create"])
  })

  it("every content save adds a revision (newest first = current); other edits and no-ops do not", async () => {
    const { id } = await withTx((tx) =>
      createPromptTemplate(tx, input(), actor)
    )
    created.push(id)

    const noop = await withTx((tx) =>
      updatePromptTemplate(tx, { ...input(), id }, actor)
    )
    expect(noop).toEqual({ changed: false, contentChanged: false })
    expect(await revisionCount(id)).toBe(1)

    const renamed = await withTx((tx) =>
      updatePromptTemplate(
        tx,
        { ...input({ name: `Đổi tên ${tag}`, defaultCount: 8 }), id },
        actor
      )
    )
    expect(renamed).toEqual({ changed: true, contentChanged: false })
    expect(await revisionCount(id)).toBe(1)

    const v2 = input({
      body: "A realistic smartphone photo, version two of the prompt.",
    })
    await withTx((tx) => updatePromptTemplate(tx, { ...v2, id }, actor))
    const v3 = input({
      body: v2.body,
      variations: ["on a desk", "close-up", "night"],
    })
    await withTx((tx) => updatePromptTemplate(tx, { ...v3, id }, actor))

    const revs = await listPromptTemplateRevisions(id)
    expect(revs).toHaveLength(3)
    expect(revs[0]!.variations).toEqual(["on a desk", "close-up", "night"])
    expect(revs[1]!.body).toBe(v2.body)
    expect(revs[2]!.body).toBe(input().body)
  })

  it("restore copies an old revision back and records it as a new revision", async () => {
    const { id } = await withTx((tx) =>
      createPromptTemplate(tx, input(), actor)
    )
    created.push(id)
    await withTx((tx) =>
      updatePromptTemplate(
        tx,
        {
          ...input({
            body: "Completely different prompt text for version two.",
          }),
          id,
        },
        actor
      )
    )
    const before = await listPromptTemplateRevisions(id)
    const first = before[before.length - 1]!
    const res = await withTx((tx) =>
      restorePromptTemplateRevision(tx, id, first.id, actor)
    )
    expect(res.changed).toBe(true)
    expect((await getPromptTemplate(id))?.body).toBe(input().body)
    const after = await listPromptTemplateRevisions(id)
    expect(after).toHaveLength(3)
    expect(after[0]!.body).toBe(input().body)
    // restoring the current content again is a no-op
    const again = await withTx((tx) =>
      restorePromptTemplateRevision(tx, id, after[0]!.id, actor)
    )
    expect(again.changed).toBe(false)
    expect(await revisionCount(id)).toBe(3)
  })

  it("a template without history gets a baseline revision of its old content before the first change", async () => {
    const [row] = await db
      .insert(promptTemplates)
      .values({
        ...input({ name: `Cũ ${tag}` }),
        body: "Legacy prompt body without any revision row.",
      })
      .returning({ id: promptTemplates.id })
    const id = row!.id
    created.push(id)
    expect(await revisionCount(id)).toBe(0)
    await withTx((tx) =>
      updatePromptTemplate(tx, { ...input({ name: `Cũ ${tag}` }), id }, actor)
    )
    const revs = await listPromptTemplateRevisions(id)
    expect(revs.map((r) => r.body)).toEqual([
      input().body,
      "Legacy prompt body without any revision row.",
    ])
  })

  it("duplicate starts switched off with a copy suffix; staff lists hide inactive templates", async () => {
    const { id } = await withTx((tx) =>
      createPromptTemplate(tx, input(), actor)
    )
    created.push(id)
    const copy = await withTx((tx) => duplicatePromptTemplate(tx, id, actor))
    created.push(copy.id)
    const tpl = await getPromptTemplate(copy.id)
    expect(tpl).toMatchObject({
      active: false,
      body: input().body,
      name: `${input().name} (bản sao)`,
    })
    const staff = await listPromptTemplateItems()
    expect(staff.map((x) => x.id)).not.toContain(copy.id)
    const admin = await listPromptTemplateItems({ includeInactive: true })
    expect(admin.find((x) => x.id === copy.id)?.variationCount).toBe(2)
    await withTx((tx) => setPromptTemplateActive(tx, copy.id, true, actor))
    expect((await listPromptTemplateItems()).map((x) => x.id)).toContain(
      copy.id
    )
  })

  it("delete: unused -> gone with its revisions; used by a batch -> archived (inactive), batch keeps the link", async () => {
    const unused = await withTx((tx) =>
      createPromptTemplate(tx, input(), actor)
    )
    const del = await withTx((tx) => deletePromptTemplate(tx, unused.id, actor))
    expect(del).toEqual({ result: "deleted", usedIn: 0 })
    expect(await getPromptTemplate(unused.id)).toBeNull()
    const orphanRevs = await db
      .select()
      .from(promptTemplateRevisions)
      .where(eq(promptTemplateRevisions.templateId, unused.id))
    expect(orphanRevs).toHaveLength(0)

    const used = await withTx((tx) => createPromptTemplate(tx, input(), actor))
    created.push(used.id)
    const [batch] = await db
      .insert(generationBatches)
      .values({
        mode: "feedback",
        ownerId: adminId,
        count: 1,
        templateId: used.id,
      })
      .returning({ id: generationBatches.id })
    const arch = await withTx((tx) => deletePromptTemplate(tx, used.id, actor))
    expect(arch).toEqual({ result: "archived", usedIn: 1 })
    expect((await getPromptTemplate(used.id))?.active).toBe(false)
    const [b] = await db
      .select({ templateId: generationBatches.templateId })
      .from(generationBatches)
      .where(eq(generationBatches.id, batch!.id))
    expect(b?.templateId).toBe(used.id)
  })
})
