// Web helper for activity_log: fills the client IP + user agent of the current request (Next `headers()`) and
// writes through `logActivity` (./activity.ts). Write it INSIDE the same transaction as the business change.
// Server-only (imports next/headers) - worker / CLI code uses ./activity.ts directly.
// Ported from Ads-Agent-Simple src/server/audit/activity-log.ts (v0.19.0, 9b85898).
import "server-only"
import { headers } from "next/headers"

import { db, type DbOrTx } from "@/server/db"

import {
  logActivity,
  requestMetaFromHeaders,
  type ActivityEntry,
  type RequestMeta,
} from "./activity"

export {
  actorOf,
  type ActivityAction,
  type ActivityActor,
  type ActivityEntry,
  type RequestMeta,
} from "./activity"

/** Client IP (first X-Forwarded-For hop set by Caddy) + user agent of the current request. */
export async function getRequestMeta(): Promise<RequestMeta> {
  try {
    return requestMetaFromHeaders(await headers())
  } catch {
    return { ip: null, userAgent: null }
  }
}

/** Same as `requestMetaFromHeaders` (name used by the ported auth code). */
export const metaFromHeaders = (h: Headers): RequestMeta =>
  requestMetaFromHeaders(h)

/** `logActivity` + request meta of the current request (unless the entry sets ip / userAgent itself). */
export async function logRequestActivity(
  entry: ActivityEntry,
  tx: DbOrTx = db
): Promise<void> {
  const meta =
    entry.ip === undefined && entry.userAgent === undefined
      ? await getRequestMeta()
      : null
  await logActivity(tx, {
    ...entry,
    ip: entry.ip ?? meta?.ip ?? null,
    userAgent: entry.userAgent ?? meta?.userAgent ?? null,
  })
}
