// Prompt library seed (DB, rolled back): adds every library template once, labels the starter templates, never
// re-adds a library template an admin deleted, and leaves labels an admin already set.
import { count, eq, like, sql } from "drizzle-orm"
import { describe, expect, it } from "vitest"

import { db, type Tx } from "@/server/db"
import { activityLog, promptTemplates } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import { PROMPT_LIBRARY } from "./prompt-library"
import { seedPromptLibraryInTx, STARTER_TAGS } from "./prompt-library-seed"
import {
  SEED_PROMPT_TEMPLATES,
  seedPromptTemplatesInTx,
} from "./prompt-templates"

const hasDb = isTestDbReady()

class Rollback extends Error {}

/** Run `fn` on an empty template table in a transaction that is always rolled back. */
async function onEmptyTable(fn: (tx: Tx) => Promise<void>) {
  await db
    .transaction(async (tx) => {
      // other test files insert templates concurrently: hold them off until this transaction rolls back
      await tx.execute(sql`lock table prompt_templates in exclusive mode`)
      await tx.delete(promptTemplates)
      await tx
        .delete(activityLog)
        .where(like(activityLog.action, "prompt_template.%"))
      await fn(tx)
      throw new Rollback()
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e
    })
}

async function templateCount(tx: Tx) {
  const [row] = await tx.select({ n: count() }).from(promptTemplates)
  return row?.n ?? 0
}

describe("STARTER_TAGS", () => {
  it("covers every starter template key", () => {
    expect(Object.keys(STARTER_TAGS).sort()).toEqual(
      SEED_PROMPT_TEMPLATES.map((s) => s.key).sort()
    )
  })
})

describe.skipIf(!hasDb)("seedPromptLibraryInTx (DB, rolled back)", () => {
  it("adds the library once after the starters and labels the starters", async () => {
    await onEmptyTable(async (tx) => {
      const starters = await seedPromptTemplatesInTx(tx)
      expect(starters).toBe(SEED_PROMPT_TEMPLATES.length)

      expect(await seedPromptLibraryInTx(tx)).toBe(PROMPT_LIBRARY.length)
      expect(await templateCount(tx)).toBe(starters + PROMPT_LIBRARY.length)
      expect(await seedPromptLibraryInTx(tx)).toBe(0)
      expect(await templateCount(tx)).toBe(starters + PROMPT_LIBRARY.length)

      const unlabelled = await tx
        .select({ name: promptTemplates.name })
        .from(promptTemplates)
        .where(sql`cardinality(${promptTemplates.tags}) = 0`)
      expect(unlabelled).toEqual([])

      const lib = PROMPT_LIBRARY[0]!
      const [row] = await tx
        .select({ tags: promptTemplates.tags })
        .from(promptTemplates)
        .where(eq(promptTemplates.name, lib.name))
      expect(row?.tags).toEqual([...lib.tags])
    })
  })

  it("does not re-add a deleted library template nor overwrite labels set by an admin", async () => {
    await onEmptyTable(async (tx) => {
      await seedPromptTemplatesInTx(tx)
      const [starter] = await tx
        .select({ id: promptTemplates.id })
        .from(promptTemplates)
        .limit(1)
      await tx
        .update(promptTemplates)
        .set({ tags: ["Nam"] })
        .where(eq(promptTemplates.id, starter!.id))
      await seedPromptLibraryInTx(tx)

      const lib = PROMPT_LIBRARY[0]!
      await tx.delete(promptTemplates).where(eq(promptTemplates.name, lib.name))
      const before = await templateCount(tx)
      expect(await seedPromptLibraryInTx(tx)).toBe(0)
      expect(await templateCount(tx)).toBe(before)

      const [kept] = await tx
        .select({ tags: promptTemplates.tags })
        .from(promptTemplates)
        .where(eq(promptTemplates.id, starter!.id))
      expect(kept?.tags).toEqual(["Nam"])
    })
  })
})
