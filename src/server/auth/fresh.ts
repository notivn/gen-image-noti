// Session freshness markers + the shared re-auth failure budget ("Xác minh lại"). Ported from Ads-Agent-Simple
// src/server/auth/fresh.ts (v0.19.0, 9b85898) without the Telegram-login session rule. Framework-free: used by the
// Better Auth hooks (hooks.ts, also loaded by the Better Auth CLI) as well as reauth.ts / session.ts.
//
// Two markers in Better Auth's `verification` table, keyed by sha256(session id) (never the raw id):
//  - `reauth-fresh:<h>`  the session re-authenticated (password + TOTP when 2FA is on) ≤ REAUTH_FRESH_MINUTES ago.
//  - `signin-fresh:<h>`  the session was created by a sign-in that passed EVERY factor (password-only account, or
//    password + TOTP / backup code). Sessions Better Auth creates elsewhere - change-password with
//    revokeOtherSessions, 2FA enrolment, a "trusted device" sign-in - get no marker, so their creation time never
//    makes them fresh (D1: a password change alone must not unlock the fresh-ok gates of a 2FA user).
import { createHash } from "node:crypto"
import { and, eq, gt, gte, sql } from "drizzle-orm"

import { db, type DbOrTx } from "@/server/db"
import { activityLog, verification } from "@/server/db/schema"

export const REAUTH_MAX_FAILURES = 5
export const REAUTH_WINDOW_MINUTES = 15
/** A successful re-auth (or a full sign-in) keeps the session "fresh" this long (CSV export, see isSessionFresh). */
export const REAUTH_FRESH_MINUTES = 10
export const FRESH_MS = REAUTH_FRESH_MINUTES * 60_000

const sha = (s: string) => createHash("sha256").update(s).digest("hex")
export const reauthFreshKey = (sessionId: string) =>
  `reauth-fresh:${sha(sessionId)}`
export const signInFreshKey = (sessionId: string) =>
  `signin-fresh:${sha(sessionId)}`

async function upsertMarker(tx: DbOrTx, id: string, expiresAt: Date) {
  await tx
    .insert(verification)
    .values({ id, identifier: id, value: "1", expiresAt })
    .onConflictDoUpdate({
      target: verification.id,
      set: { expiresAt, updatedAt: new Date() },
    })
}

async function markerAlive(tx: DbOrTx, id: string): Promise<boolean> {
  const rows = await tx
    .select({ id: verification.id })
    .from(verification)
    .where(and(eq(verification.id, id), gt(verification.expiresAt, new Date())))
    .limit(1)
  return rows.length > 0
}

/** The session re-authenticated just now (withReauth, after a successful FULL check). */
export async function markReauthFresh(
  tx: DbOrTx,
  sessionId: string
): Promise<void> {
  await upsertMarker(
    tx,
    reauthFreshKey(sessionId),
    new Date(Date.now() + FRESH_MS)
  )
}

/** The session was created by a sign-in that passed every factor (auth hooks). */
export async function markSignInVerified(
  sessionId: string,
  tx: DbOrTx = db
): Promise<void> {
  await upsertMarker(
    tx,
    signInFreshKey(sessionId),
    new Date(Date.now() + FRESH_MS)
  )
}

/** True while the sign-in marker of this session exists (≤ REAUTH_FRESH_MINUTES after a full sign-in). */
export async function isSignInVerified(
  sessionId: string,
  tx: DbOrTx = db
): Promise<boolean> {
  return markerAlive(tx, signInFreshKey(sessionId))
}

/** True when this session re-authenticated within the last REAUTH_FRESH_MINUTES. */
export async function isReauthFresh(
  sessionId: string,
  tx: DbOrTx = db
): Promise<boolean> {
  return markerAlive(tx, reauthFreshKey(sessionId))
}

/**
 * The value AppSession.sessionCreatedAt gets (session.ts): the creation time only when that session is young AND was
 * created by a full sign-in (marker). Older sessions return undefined - their creation time can no longer make them
 * fresh, so the marker is not even looked up (no extra query on most requests).
 */
export async function verifiedSignInTime(
  sessionId: string,
  createdAt: number,
  now = Date.now()
): Promise<number | undefined> {
  if (!Number.isFinite(createdAt) || now - createdAt > FRESH_MS)
    return undefined
  try {
    return (await isSignInVerified(sessionId)) ? createdAt : undefined
  } catch {
    return undefined // fail closed: not fresh (the user is asked for the password again)
  }
}

/** Re-auth failures of `actorId` in the current window (all actions; activity_log metadata.reauth = true). */
export async function recentReauthFailures(
  tx: DbOrTx,
  actorId: string
): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(activityLog)
    .where(
      and(
        eq(activityLog.actorId, actorId),
        eq(activityLog.status, "failure"),
        sql`${activityLog.metadata}->>'reauth' = 'true'`,
        gte(
          activityLog.createdAt,
          sql`now() - make_interval(mins => ${REAUTH_WINDOW_MINUTES})`
        )
      )
    )
  return Number(r?.n ?? 0)
}
