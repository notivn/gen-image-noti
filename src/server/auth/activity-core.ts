// Framework-free activity_log writer for Better Auth hooks (also loaded by the Better Auth CLI via auth-cli.ts) and
// scripts/cli.ts. Thin wrapper over @/server/audit/activity. Ported from Ads-Agent-Simple (v0.19.0).
import {
  CLI_ACTOR,
  logActivity,
  requestMetaFromHeaders,
  type ActivityEntry,
  type RequestMeta,
} from "@/server/audit/activity"
import { db, type DbOrTx } from "@/server/db"

export type CoreActivityEntry = ActivityEntry
export type { RequestMeta }
export { CLI_ACTOR, requestMetaFromHeaders }

/** Insert one activity_log row (metadata is redacted + capped). Pass `tx` to share a transaction. */
export async function insertActivity(
  entry: CoreActivityEntry,
  tx: DbOrTx = db
): Promise<void> {
  await logActivity(tx, entry)
}
