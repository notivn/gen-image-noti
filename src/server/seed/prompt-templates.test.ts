// Starter prompt templates: content rules (honest, no placeholders left dangling, both modes) and the idempotent
// seed. The DB part runs inside a transaction that is rolled back, so it can empty the table without touching other
// test files that share the database.
import { count, eq, like, sql } from "drizzle-orm"
import { describe, expect, it } from "vitest"

import { db, type Tx } from "@/server/db"
import {
  activityLog,
  promptTemplateRevisions,
  promptTemplates,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { promptTemplateSchema } from "@/lib/schemas/assets"

import {
  SEED_PROMPT_TEMPLATES,
  seedPromptTemplatesInTx,
} from "./prompt-templates"

describe("SEED_PROMPT_TEMPLATES", () => {
  it("6-10 valid templates covering feedback and compose, unique keys and names", () => {
    expect(SEED_PROMPT_TEMPLATES.length).toBeGreaterThanOrEqual(6)
    expect(SEED_PROMPT_TEMPLATES.length).toBeLessThanOrEqual(10)
    expect(new Set(SEED_PROMPT_TEMPLATES.map((s) => s.key)).size).toBe(
      SEED_PROMPT_TEMPLATES.length
    )
    expect(new Set(SEED_PROMPT_TEMPLATES.map((s) => s.name)).size).toBe(
      SEED_PROMPT_TEMPLATES.length
    )
    expect(new Set(SEED_PROMPT_TEMPLATES.map((s) => s.mode))).toEqual(
      new Set(["feedback", "compose"])
    )
    for (const s of SEED_PROMPT_TEMPLATES) {
      const parsed = promptTemplateSchema.safeParse({
        ...s,
        providerPref: "auto",
        active: true,
      })
      expect(parsed.success, s.key).toBe(true)
      expect(s.variations.length, s.key).toBeGreaterThanOrEqual(5)
    }
  })

  it("prompts make no AI-detection claims and leave no placeholders for the builder to fill badly", () => {
    for (const s of SEED_PROMPT_TEMPLATES) {
      const text = `${s.body} ${s.variations.join(" ")}`.toLowerCase()
      expect(text).not.toMatch(/undetect|detector|synthid|not ai|no ai|bypass/)
      expect(s.body).not.toMatch(/\{\{/)
      expect(`${s.name}${s.description}`).not.toContain(
        String.fromCharCode(0x2014)
      )
    }
  })
})

const hasDb = isTestDbReady()

class Rollback extends Error {}

/** Run `fn` in a transaction that is always rolled back. */
async function inRolledBackTx(fn: (tx: Tx) => Promise<void>) {
  await db
    .transaction(async (tx) => {
      await fn(tx)
      throw new Rollback()
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e
    })
}

describe.skipIf(!hasDb)("seedPromptTemplatesInTx (DB, rolled back)", () => {
  it("seeds an empty install once: templates + one revision each + an activity row each; then no-op", async () => {
    await inRolledBackTx(async (tx) => {
      // other test files insert templates concurrently: hold them off until this transaction rolls back
      await tx.execute(sql`lock table prompt_templates in exclusive mode`)
      await tx.delete(promptTemplates)
      await tx
        .delete(activityLog)
        .where(like(activityLog.action, "prompt_template.%"))
      const n = SEED_PROMPT_TEMPLATES.length

      expect(await seedPromptTemplatesInTx(tx)).toBe(n)
      const [tpl] = await tx.select({ n: count() }).from(promptTemplates)
      const [rev] = await tx
        .select({ n: count() })
        .from(promptTemplateRevisions)
      const [log] = await tx
        .select({ n: count() })
        .from(activityLog)
        .where(eq(activityLog.action, "prompt_template.create"))
      expect(tpl?.n).toBe(n)
      expect(rev?.n).toBe(n)
      expect(log?.n).toBe(n)

      // second call (and a third): nothing more
      expect(await seedPromptTemplatesInTx(tx)).toBe(0)
      expect(await seedPromptTemplatesInTx(tx)).toBe(0)
      const [again] = await tx.select({ n: count() }).from(promptTemplates)
      expect(again?.n).toBe(n)
    })
  })

  it("does not re-seed after an admin deleted every template (activity history exists)", async () => {
    await inRolledBackTx(async (tx) => {
      // other test files insert templates concurrently: hold them off until this transaction rolls back
      await tx.execute(sql`lock table prompt_templates in exclusive mode`)
      await tx.delete(promptTemplates)
      await tx
        .delete(activityLog)
        .where(like(activityLog.action, "prompt_template.%"))
      await tx.insert(activityLog).values({
        action: "prompt_template.delete",
        actorRole: "admin",
        targetType: "prompt_template",
      })
      expect(await seedPromptTemplatesInTx(tx)).toBe(0)
      const [tpl] = await tx.select({ n: count() }).from(promptTemplates)
      expect(tpl?.n).toBe(0)
    })
  })
})
