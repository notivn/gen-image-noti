// Installs the 6 starter characters (seed/characters.ts, photos in seed/characters/) into the Kho, once per character:
// a character whose seed key is already in the activity log (created before, even if an admin deleted it since) is
// never added again. Photos go through the normal upload path (sanitizeUpload: re-encoded, metadata stripped) and are
// stored as `character` assets owned by nobody (createdBy null = admins edit them, staff use them). Serialised with an
// advisory lock; checked once per process (cheap afterwards). A failure never breaks the page: it is logged and
// retried on the next visit. Framework-free (no next/*).
import { and, eq, sql } from "drizzle-orm"

import { logActivity, SYSTEM_ACTOR } from "@/server/audit/activity"
import { withTx, type DbOrTx } from "@/server/db"
import { activityLog, characterImages, characters } from "@/server/db/schema"
import { sanitizeUpload } from "@/server/image/upload"
import { upsertCharacterTags } from "@/server/services/character-tags"
import { saveAsset } from "@/server/storage/media-store"
import { readSeedFile } from "@/server/storage/seed-files"

import { SEED_CHARACTERS, type SeedCharacter } from "./characters"

/** advisory lock key (pg_advisory_xact_lock), distinct from the prompt seeds' */
const CHARACTERS_LOCK_KEY = 7373813

let checked: Promise<number> | null = null

/**
 * Adds the missing starter characters (first call of the process only). Returns how many were inserted; never throws
 * (an error is logged and the next call tries again).
 */
export function ensureCharactersSeeded(): Promise<number> {
  checked ??= withTx((tx) => seedCharactersInTx(tx)).catch((e: unknown) => {
    checked = null
    console.error("[seed] starter characters not installed:", e)
    return 0
  })
  return checked
}

/** seed keys of the starter characters ever created */
async function seededKeys(tx: DbOrTx): Promise<Set<string>> {
  const rows = await tx
    .select({ key: sql<string>`${activityLog.metadata}->>'seed'` })
    .from(activityLog)
    .where(
      and(
        eq(activityLog.action, "character.create"),
        sql`${activityLog.metadata} ? 'seed'`
      )
    )
  return new Set(rows.map((r) => r.key))
}

export async function seedCharactersInTx(
  tx: DbOrTx,
  list: readonly SeedCharacter[] = SEED_CHARACTERS
): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(${CHARACTERS_LOCK_KEY})`)
  const seen = await seededKeys(tx)
  const missing = list.filter((c) => !seen.has(c.key))
  if (!missing.length) return 0
  // one transaction = one now(): explicit times keep the list order in the Kho (newest first = first in the list)
  const base = Date.now()
  for (const c of missing) {
    const index = list.indexOf(c)
    const assetIds: string[] = []
    for (const file of c.files) {
      const clean = await sanitizeUpload(await readSeedFile("characters", file))
      const asset = await saveAsset(
        {
          buffer: clean.buffer,
          kind: "character",
          mime: clean.mime,
          width: clean.width,
          height: clean.height,
          ownerId: null,
          downloadName: `${c.name}.${clean.ext}`,
        },
        tx
      )
      assetIds.push(asset.id)
    }
    const tags = await upsertCharacterTags(tx, c.tags, null)
    const at = new Date(base - index * 1000)
    const [row] = await tx
      .insert(characters)
      .values({
        name: c.name,
        tags,
        assetId: assetIds[0]!,
        createdBy: null,
        createdAt: at,
        updatedAt: at,
      })
      .returning({ id: characters.id })
    await tx.insert(characterImages).values(
      assetIds.map((assetId, position) => ({
        characterId: row!.id,
        assetId,
        position,
      }))
    )
    await logActivity(tx, {
      actor: SYSTEM_ACTOR,
      action: "character.create",
      target: { type: "character", id: row!.id, label: c.name },
      metadata: { seed: c.key, tags, images: assetIds.length },
    })
  }
  return missing.length
}

/** test hook: forget the per-process check */
export function resetCharactersSeedCache(): void {
  checked = null
}
