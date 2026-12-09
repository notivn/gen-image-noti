// Checks around drizzle's migrator (LOW-D11), used by scripts/migrate.ts and its tests. No app imports.
//
// drizzle applies a journal entry only when its `when` (folderMillis) is GREATER than the created_at of the last
// applied migration: an entry whose `when` is not strictly increasing is skipped SILENTLY. So:
//  - before migrating: the journal's `when` must strictly increase (also checked in CI by migrate-check.test.ts);
//  - after migrating: every local migration must have been applied (sha256 of the file = the hash drizzle stores).
// A database that is AHEAD of this image (the updater rolled the app back; migrations are never reversed, 14 §5) is
// fine. An applied migration whose file changed afterwards is reported as a warning only (never block a start).
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

/**
 * pg-boss schema version (node_modules/pg-boss/package.json#pgboss.schema) this release line was checked with. The
 * migrate step upgrades the pg-boss schema (F2); a NEW schema version is not rollback compatible (an older worker
 * refuses a newer schema), so a pg-boss upgrade that bumps it must say so in the release notes (14 §5, §8).
 * migrate-check.test.ts fails when the installed pg-boss differs - update this constant together with that note.
 */
export const PGBOSS_SCHEMA_VERSION = 46

export interface JournalEntry {
  idx: number
  when: number
  tag: string
}

export function readJournal(folder: string): JournalEntry[] {
  const file = path.join(folder, "meta", "_journal.json")
  if (!existsSync(file)) throw new Error(`không thấy ${file}`)
  const j = JSON.parse(readFileSync(file, "utf8")) as {
    entries?: JournalEntry[]
  }
  return j.entries ?? []
}

/** Problems of the journal itself (empty = OK): `when` must strictly increase, tags unique. */
export function journalProblems(entries: JournalEntry[]): string[] {
  const out: string[] = []
  const tags = new Set<string>()
  entries.forEach((e, i) => {
    if (tags.has(e.tag)) out.push(`tag trùng: ${e.tag}`)
    tags.add(e.tag)
    if (!Number.isFinite(e.when)) out.push(`${e.tag}: thiếu "when"`)
    const prev = entries[i - 1]
    if (prev && !(e.when > prev.when))
      out.push(
        `${e.tag}: "when" (${e.when}) không lớn hơn ${prev.tag} (${prev.when}) - drizzle sẽ BỎ QUA migration này`
      )
  })
  return out
}

/** sha256 of every local migration file, in journal order (same hash drizzle stores in __drizzle_migrations). */
export function localMigrationHashes(
  folder: string,
  entries = readJournal(folder)
): { tag: string; hash: string }[] {
  return entries.map((e) => ({
    tag: e.tag,
    hash: createHash("sha256")
      .update(readFileSync(path.join(folder, `${e.tag}.sql`)).toString())
      .digest("hex"),
  }))
}

export interface AppliedCheck {
  /** local migrations not applied (an error: the schema is behind this image) */
  missing: string[]
  /** local migrations whose file hash differs from the applied one at the same position (warning) */
  changed: string[]
  /** applied migrations beyond the local journal (the DB is ahead - rollback; info) */
  ahead: number
}

/**
 * Compare the applied hashes (ordered by created_at, id) with the local journal. Local migrations whose hash was never
 * applied are MISSING when the database has fewer applied rows than the journal has entries (one was skipped or not
 * run); with at least as many rows, they are files CHANGED after being applied (warning only).
 */
export function checkApplied(
  applied: string[],
  local: { tag: string; hash: string }[]
): AppliedCheck {
  const appliedSet = new Set(applied)
  const notApplied = local
    .filter((m) => !appliedSet.has(m.hash))
    .map((m) => m.tag)
  const behind = applied.length < local.length
  return {
    missing: behind ? notApplied : [],
    changed: behind ? [] : notApplied,
    ahead: Math.max(0, applied.length - local.length),
  }
}
