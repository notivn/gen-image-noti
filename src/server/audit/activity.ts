// Human activity log (activity_log, architecture.md §4). Write it INSIDE the same transaction as the business change:
//
//   await withTx(async (tx) => {
//     await tx.update(promptTemplates).set(...)
//     await logActivity(tx, { actor: actorOf(user), action: "prompt_template.update", target: {...},
//       metadata: { before, after } })
//   })
//
// Framework-free (no `next/*`, no `server-only`): used by services, Better Auth hooks, the CLI and the worker.
// Web code that wants the client IP / user agent of the current request uses `logRequestActivity`
// (./activity-log.ts), which reads `headers()` and calls this function.
// Ported from Ads-Agent-Simple src/server/audit/activity.ts (v0.19.0, 9b85898).
import type { DbOrTx } from "@/server/db"
import type { ActivityAction } from "@/server/db/enums"
import { activityLog } from "@/server/db/schema"
import { normalizeIp } from "@/server/net/ip"

import { capJson } from "./cap-json"

export type { ActivityAction }

/** metadata is redacted + capped to 16 KB before insert */
export const ACTIVITY_METADATA_MAX_BYTES = 16 * 1024

export interface ActivityActor {
  id: string | null
  email: string | null
  /** "admin" | "staff" | "cli" | "system" */
  role: string | null
}

export interface ActivityEntry {
  actor: ActivityActor
  action: ActivityAction
  target?: { type: string; id?: string | null; label?: string | null }
  status?: "success" | "failure"
  /** diff {before, after}, reason, counts... - redacted + capped automatically */
  metadata?: Record<string, unknown>
  ip?: string | null
  userAgent?: string | null
}

export interface RequestMeta {
  ip: string | null
  userAgent: string | null
}

/**
 * One spelling per address: normalizeIp (zone id and "[...]" / port dropped, "::ffff:a.b.c.d"
 * -> IPv4, lower case) + an IPv6 address in its canonical RFC 5952 form (WHATWG URL serialiser: no leading zeros,
 * longest zero run compressed) and a hex-written IPv4-mapped address ("::ffff:102:304") as IPv4. Without it one IPv6
 * address written many ways opened as many per-IP counters (lockout, rate limits). null = not an IP.
 */
export function canonicalClientIp(
  raw: string | null | undefined
): string | null {
  const ip = normalizeIp(raw)
  if (!ip || !ip.includes(":")) return ip
  let host: string
  try {
    host = new URL(`http://[${ip}]/`).hostname.slice(1, -1)
  } catch {
    return null
  }
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host)
  if (mapped) {
    const hi = parseInt(mapped[1]!, 16)
    const lo = parseInt(mapped[2]!, 16)
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
  }
  return host
}

/**
 * Only the first X-Forwarded-For hop is trusted: Caddy / the Nginx config OVERWRITE it with the connecting address, so
 * a browser cannot choose it. Known limit: a container on an internal Docker network that calls web:3000
 * directly (bypassing Caddy) can claim any address - per-IP limits are therefore never the only defence (lockout.ts
 * counts per account), and the IP in the log is evidence only for requests that came through the proxy. X-Real-IP is
 * attacker-controlled and ignored. The address is canonicalised (canonicalClientIp); IPv6 zone ids are dropped
 * (rejected by the `inet` column - they would abort the transaction that writes the log).
 */
export function requestMetaFromHeaders(
  h: Headers | null | undefined
): RequestMeta {
  if (!h) return { ip: null, userAgent: null }
  return {
    ip: canonicalClientIp(h.get("x-forwarded-for")?.split(",")[0]),
    userAgent: h.get("user-agent")?.slice(0, 512) ?? null,
  }
}

/** Insert one activity_log row. Pass the business transaction as `tx`. */
export async function logActivity(
  tx: DbOrTx,
  entry: ActivityEntry
): Promise<void> {
  const capped = capJson(entry.metadata ?? {}, ACTIVITY_METADATA_MAX_BYTES)
  await tx.insert(activityLog).values({
    actorId: entry.actor.id,
    actorEmail: entry.actor.email,
    actorRole: entry.actor.role,
    action: entry.action,
    targetType: entry.target?.type ?? null,
    targetId: entry.target?.id ?? null,
    targetLabel: entry.target?.label?.slice(0, 300) ?? null,
    status: entry.status ?? "success",
    ip: entry.ip ?? null,
    userAgent: entry.userAgent ?? null,
    metadata: (capped.json ?? {}) as Record<string, unknown>,
  })
}

/** Actor of a signed-in user (session.user). */
export function actorOf(user: {
  id: string
  email: string
  role?: string | null
}): ActivityActor {
  return { id: user.id, email: user.email, role: user.role ?? null }
}

/** Actor used for CLI-originated changes (no signed-in user). */
export const CLI_ACTOR: ActivityActor = { id: null, email: null, role: "cli" }

/** Actor used for changes made by the system itself (worker jobs, updater results). */
export const SYSTEM_ACTOR: ActivityActor = {
  id: null,
  email: null,
  role: "system",
}
