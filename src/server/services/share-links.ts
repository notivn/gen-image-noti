// Share links of library images (product.md §4.4b, .agents/references/share-links.md). Framework-free (no next/*).
//
// Who may do what:
//   create   - a user who may manage the item (batch owner or admin: requireManagedItems), item finished
//   list     - staff: the links THEY created; admins: every link
//   update / revoke / delete - the creator, or an admin (a staff member never sees another user's link: 404)
// Public side (no session needed): resolveShareToken() loads the link + everything the access rule needs on every
// request (src/server/share/access.ts), unlockShareLink() checks a password with a rate limit per link + client IP.
// Every mutation writes its activity_log row in the same transaction (link id, item, mode, expiry - never the token
// or the password).
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import { actorOf, logActivity, type RequestMeta } from "@/server/audit/activity"
import { consumeQuota } from "@/server/auth/quota"
import { open, seal } from "@/server/crypto/secret-box"
import { db, withTx, type DbOrTx } from "@/server/db"
import type { ShareLinkMode } from "@/server/db/enums"
import {
  assets,
  generationBatches,
  generationItems,
  promptTemplates,
  shareLinks,
  user,
} from "@/server/db/schema"
import { appBaseUrl } from "@/server/env"
import {
  decideShareAccess,
  isShareLinkLive,
  shareLinkStatus,
  type ShareAccess,
  type ShareLinkState,
} from "@/server/share/access"
import { hashSharePassword, verifySharePassword } from "@/server/share/password"
import {
  hashShareToken,
  isWellFormedShareToken,
  newShareToken,
  shareUrl,
} from "@/server/share/token"
import {
  signUnlockCookie,
  unlockCookieExpiry,
  verifyUnlockCookie,
} from "@/server/share/unlock-cookie"
import { getAsset, type Asset } from "@/server/storage/media-store"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import {
  computeShareExpiry,
  SHARE_LINKS_PER_ITEM_MAX,
  type ShareExpiry,
  type ShareListFilter,
  type ShareLinkStatus,
} from "@/lib/schemas/share-links"

import { currentOutputs, LibraryError, requireManagedItems } from "./library"

export interface ShareActor {
  id: string
  role: "admin" | "staff"
  email: string
}

export class ShareLinkError extends Error {
  constructor(
    readonly code:
      "not_found" | "forbidden" | "invalid_state" | "limit" | "rate_limited",
    message: string,
    readonly fieldErrors?: Record<string, string>
  ) {
    super(message)
    this.name = "ShareLinkError"
  }
}

/** wrong-password budget: per link + client IP, and per link from any IP (spoofed X-Forwarded-For inside Docker) */
export const UNLOCK_MAX_PER_IP = 10
export const UNLOCK_MAX_PER_LINK = 30
export const UNLOCK_WINDOW_MS = 15 * 60_000
/** new links per user */
export const CREATE_MAX_PER_USER = 60
export const CREATE_WINDOW_MS = 10 * 60_000

// ---------------------------------------------------------------------------------------------------------------
// Public side: resolve a token
// ---------------------------------------------------------------------------------------------------------------

export interface ResolvedShare {
  link: {
    id: string
    mode: ShareLinkMode
    passwordHash: string | null
    accessVersion: number
    allowDownload: boolean
    expiresAt: Date | null
  }
  state: ShareLinkState
  /** the current exported JPG of the item (null when it is not available) */
  output: Asset | null
}

/**
 * Everything the access rule needs for a token, read fresh on every request. null = malformed or unknown token
 * (the lookup is by SHA-256, so the database never sees the token and an index probe reveals nothing about it).
 */
export async function resolveShareToken(
  token: string,
  tx: DbOrTx = db
): Promise<ResolvedShare | null> {
  if (!isWellFormedShareToken(token)) return null
  const [row] = await tx
    .select({
      id: shareLinks.id,
      mode: shareLinks.mode,
      passwordHash: shareLinks.passwordHash,
      accessVersion: shareLinks.accessVersion,
      allowDownload: shareLinks.allowDownload,
      expiresAt: shareLinks.expiresAt,
      revokedAt: shareLinks.revokedAt,
      itemId: generationItems.id,
      itemStatus: generationItems.status,
      outputAssetId: generationItems.outputAssetId,
      thumbAssetId: generationItems.thumbAssetId,
      batchDeletedAt: generationBatches.deletedAt,
      creatorBanned: user.banned,
    })
    .from(shareLinks)
    .innerJoin(generationItems, eq(generationItems.id, shareLinks.itemId))
    .innerJoin(generationBatches, eq(generationBatches.id, shareLinks.batchId))
    .innerJoin(user, eq(user.id, shareLinks.createdBy))
    .where(eq(shareLinks.tokenHash, hashShareToken(token)))
    .limit(1)
  if (!row) return null
  const itemDone = row.itemStatus === "done"
  let output: Asset | null = null
  if (itemDone && !row.revokedAt && !row.batchDeletedAt) {
    const current = (
      await currentOutputs(
        [
          {
            id: row.itemId,
            outputAssetId: row.outputAssetId,
            thumbAssetId: row.thumbAssetId,
          },
        ],
        tx
      )
    ).get(row.itemId)
    const asset = current?.outputAssetId
      ? await getAsset(current.outputAssetId, tx)
      : null
    // only an exported JPG is ever served (never master / raw / thumb)
    if (asset && asset.kind === "output" && asset.mime === "image/jpeg")
      output = asset
  }
  return {
    link: {
      id: row.id,
      mode: row.mode as ShareLinkMode,
      passwordHash: row.passwordHash,
      accessVersion: row.accessVersion,
      allowDownload: row.allowDownload,
      expiresAt: row.expiresAt,
    },
    state: {
      mode: row.mode as ShareLinkMode,
      revokedAt: row.revokedAt,
      expiresAt: row.expiresAt,
      batchDeleted: !!row.batchDeletedAt,
      itemDone,
      outputAvailable: !!output,
      creatorActive: !row.creatorBanned,
    },
    output,
  }
}

/**
 * Access of a visitor to a token: the resolved link (null when unknown) + the decision. `unlockCookie` = the raw value
 * of the unlock cookie (checked against the link's id + access version + its own expiry).
 */
export async function checkShareAccess(
  token: string,
  viewer: { signedIn: boolean; unlockCookie: string | null | undefined },
  cookieKey: Buffer,
  now = new Date()
): Promise<{ access: ShareAccess; share: ResolvedShare | null }> {
  const share = await resolveShareToken(token)
  const unlocked =
    !!share &&
    share.link.mode === "password" &&
    verifyUnlockCookie(
      viewer.unlockCookie,
      cookieKey,
      { linkId: share.link.id, accessVersion: share.link.accessVersion },
      now.getTime()
    )
  const access = decideShareAccess(
    share?.state ?? null,
    { signedIn: viewer.signedIn, unlocked },
    now
  )
  return { access, share }
}

/** +1 view (page loads that showed the image). Best effort: a failure never breaks the page. */
export async function recordShareView(linkId: string): Promise<void> {
  try {
    await db
      .update(shareLinks)
      .set({
        viewCount: sql`${shareLinks.viewCount} + 1`,
        lastViewedAt: new Date(),
        // keep updated_at for owner changes only
        updatedAt: sql`${shareLinks.updatedAt}`,
      })
      .where(eq(shareLinks.id, linkId))
  } catch {
    /* counting is cosmetic */
  }
}

export type UnlockResult =
  | { ok: true; cookieValue: string; expires: Date }
  | { ok: false; reason: "gone" | "wrong" }
  | { ok: false; reason: "limited"; retryAfterSec: number }

/**
 * Check the password of a "password" link. Every attempt is counted BEFORE the (slow) KDF runs: 10 per link + client
 * IP and 30 per link (any IP) within 15 minutes. A dead / unknown / non-password link answers "gone" (no oracle).
 */
export async function unlockShareLink(
  token: string,
  password: string,
  clientIp: string | null,
  cookieKey: Buffer,
  now = new Date()
): Promise<UnlockResult> {
  const share = await resolveShareToken(token)
  if (
    !share ||
    share.link.mode !== "password" ||
    !isShareLinkLive(share.state, now)
  )
    return { ok: false, reason: "gone" }
  const perIp = await consumeQuota(
    "share-unlock-ip",
    `${share.link.id}|${clientIp ?? "unknown"}`,
    UNLOCK_MAX_PER_IP,
    UNLOCK_WINDOW_MS,
    now.getTime()
  )
  // an IP that is already blocked stops here: its extra tries must not also eat the link-wide budget (that would let
  // one client lock real viewers out faster)
  if (!perIp.allowed)
    return { ok: false, reason: "limited", retryAfterSec: perIp.retryAfterSec }
  const perLink = await consumeQuota(
    "share-unlock",
    share.link.id,
    UNLOCK_MAX_PER_LINK,
    UNLOCK_WINDOW_MS,
    now.getTime()
  )
  if (!perLink.allowed)
    return {
      ok: false,
      reason: "limited",
      retryAfterSec: perLink.retryAfterSec,
    }
  if (!(await verifySharePassword(password, share.link.passwordHash)))
    return { ok: false, reason: "wrong" }
  const exp = unlockCookieExpiry(now.getTime(), share.link.expiresAt)
  return {
    ok: true,
    cookieValue: signUnlockCookie(
      { linkId: share.link.id, accessVersion: share.link.accessVersion, exp },
      cookieKey
    ),
    expires: new Date(exp),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Owner side
// ---------------------------------------------------------------------------------------------------------------

/** The link (row-locked when `forUpdate`) when the actor may manage it: creator or admin. Otherwise 404. */
async function requireOwnLink(
  actor: ShareActor,
  linkId: string,
  tx: DbOrTx,
  forUpdate = false
) {
  const q = tx
    .select()
    .from(shareLinks)
    .where(
      and(
        eq(shareLinks.id, linkId),
        actor.role === "admin" ? undefined : eq(shareLinks.createdBy, actor.id)
      )
    )
    .limit(1)
  const [row] = forUpdate ? await q.for("update") : await q
  if (!row) throw new ShareLinkError("not_found", t.errors.notFound)
  return row
}

/** The item when the actor may manage it (batch owner or admin, batch not deleted); library errors -> share errors. */
async function requireItem(actor: ShareActor, itemId: string, tx: DbOrTx) {
  try {
    return await requireManagedItems(actor, [itemId], tx)
  } catch (e) {
    if (!(e instanceof LibraryError)) throw e
    throw e.code === "forbidden"
      ? new ShareLinkError("forbidden", t.errors.notManageable)
      : new ShareLinkError("not_found", t.errors.itemNotFound)
  }
}

function linkUrl(row: {
  tokenHash: string
  tokenEnc: string | null
}): string | null {
  const token = open(row.tokenEnc, row.tokenHash)
  // the box is bound to the hash (aad) and re-checked: a value moved between rows never yields a link
  if (!token || hashShareToken(token) !== row.tokenHash) return null
  return shareUrl(appBaseUrl(), token)
}

function expiryMeta(d: Date | null): string | null {
  return d ? d.toISOString() : null
}

export interface CreatedShareLink {
  id: string
  /** full link to copy (shown once even when ENCRYPTION_KEYS is not set) */
  url: string
}

export async function createShareLink(
  actor: ShareActor,
  input: {
    itemId: string
    mode: ShareLinkMode
    password: string | null
    expiry: ShareExpiry
    allowDownload: boolean
  },
  meta: RequestMeta = { ip: null, userAgent: null },
  now = new Date()
): Promise<CreatedShareLink> {
  const quota = await consumeQuota(
    "share-create",
    actor.id,
    CREATE_MAX_PER_USER,
    CREATE_WINDOW_MS,
    now.getTime()
  )
  if (!quota.allowed)
    throw new ShareLinkError("rate_limited", t.errors.rateLimited)
  if (input.mode === "password" && !input.password)
    throw new ShareLinkError("invalid_state", t.errors.passwordRequired, {
      password: t.errors.passwordRequired,
    })
  // the KDF runs before the transaction (no row lock held while hashing)
  const passwordHash =
    input.mode === "password" ? await hashSharePassword(input.password!) : null
  const token = newShareToken()
  const tokenHash = hashShareToken(token)
  const expiresAt = computeShareExpiry(input.expiry, now)
  return withTx(async (tx) => {
    const [item] = await requireItem(actor, input.itemId, tx)
    if (!item || item.status !== "done" || !item.outputAssetId)
      throw new ShareLinkError("invalid_state", t.errors.itemNotReady)
    // serialise concurrent creates for the same item before counting
    await tx
      .select({ id: generationItems.id })
      .from(generationItems)
      .where(eq(generationItems.id, item.id))
      .for("update")
    const [{ n } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(shareLinks)
      .where(and(eq(shareLinks.itemId, item.id), isNull(shareLinks.revokedAt)))
    if (n >= SHARE_LINKS_PER_ITEM_MAX)
      throw new ShareLinkError(
        "limit",
        t.errors.tooManyForItem(SHARE_LINKS_PER_ITEM_MAX)
      )
    const [row] = await tx
      .insert(shareLinks)
      .values({
        itemId: item.id,
        batchId: item.batchId,
        createdBy: actor.id,
        tokenHash,
        tokenEnc: seal(token, tokenHash),
        mode: input.mode,
        passwordHash,
        allowDownload: input.allowDownload,
        expiresAt,
      })
      .returning({ id: shareLinks.id })
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "share.create",
      target: { type: "share_link", id: row!.id },
      metadata: {
        itemId: item.id,
        batchId: item.batchId,
        mode: input.mode,
        expiresAt: expiryMeta(expiresAt),
        allowDownload: input.allowDownload,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return { id: row!.id, url: shareUrl(appBaseUrl(), token) }
  })
}

export async function updateShareLink(
  actor: ShareActor,
  input: {
    linkId: string
    mode: ShareLinkMode
    /** new password (mode "password"); null = keep the current one */
    password: string | null
    expiry: ShareExpiry | { kind: "keep" }
    allowDownload: boolean
  },
  meta: RequestMeta = { ip: null, userAgent: null },
  now = new Date()
): Promise<void> {
  const newHash =
    input.mode === "password" && input.password
      ? await hashSharePassword(input.password)
      : null
  await withTx(async (tx) => {
    const link = await requireOwnLink(actor, input.linkId, tx, true)
    if (link.revokedAt)
      throw new ShareLinkError("invalid_state", t.errors.revoked)
    let passwordHash: string | null = null
    if (input.mode === "password") {
      passwordHash =
        newHash ?? (link.mode === "password" ? link.passwordHash : null)
      if (!passwordHash)
        throw new ShareLinkError("invalid_state", t.errors.passwordRequired, {
          password: t.errors.passwordRequired,
        })
    }
    const accessChanged = input.mode !== link.mode || !!newHash
    const expiresAt =
      input.expiry.kind === "keep"
        ? link.expiresAt
        : computeShareExpiry(input.expiry, now)
    await tx
      .update(shareLinks)
      .set({
        mode: input.mode,
        passwordHash,
        allowDownload: input.allowDownload,
        expiresAt,
        accessVersion: accessChanged
          ? sql`${shareLinks.accessVersion} + 1`
          : link.accessVersion,
      })
      .where(eq(shareLinks.id, link.id))
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "share.update",
      target: { type: "share_link", id: link.id },
      metadata: {
        itemId: link.itemId,
        before: {
          mode: link.mode,
          expiresAt: expiryMeta(link.expiresAt),
          allowDownload: link.allowDownload,
        },
        after: {
          mode: input.mode,
          expiresAt: expiryMeta(expiresAt),
          allowDownload: input.allowDownload,
        },
        newPasswordSet: !!newHash,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
  })
}

/** "Thu hồi": the link stops working at once (every request re-checks), the row stays as "Đã thu hồi". */
export async function revokeShareLink(
  actor: ShareActor,
  linkId: string,
  meta: RequestMeta = { ip: null, userAgent: null }
): Promise<{ alreadyRevoked: boolean }> {
  return withTx(async (tx) => {
    const link = await requireOwnLink(actor, linkId, tx, true)
    if (link.revokedAt) return { alreadyRevoked: true }
    await tx
      .update(shareLinks)
      .set({
        revokedAt: new Date(),
        revokedBy: actor.id,
        accessVersion: sql`${shareLinks.accessVersion} + 1`,
      })
      .where(eq(shareLinks.id, link.id))
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "share.revoke",
      target: { type: "share_link", id: link.id },
      metadata: { itemId: link.itemId, batchId: link.batchId, mode: link.mode },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return { alreadyRevoked: false }
  })
}

/** "Xoá": the row goes (the link is dead because nothing matches its token any more). */
export async function deleteShareLink(
  actor: ShareActor,
  linkId: string,
  meta: RequestMeta = { ip: null, userAgent: null }
): Promise<void> {
  await withTx(async (tx) => {
    const link = await requireOwnLink(actor, linkId, tx, true)
    await tx.delete(shareLinks).where(eq(shareLinks.id, link.id))
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "share.delete",
      target: { type: "share_link", id: link.id },
      metadata: {
        itemId: link.itemId,
        batchId: link.batchId,
        mode: link.mode,
        wasRevoked: !!link.revokedAt,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
  })
}

// ---------------------------------------------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------------------------------------------

export interface ShareLinkView {
  id: string
  /** the link to copy again; null when the token cannot be recovered (ENCRYPTION_KEYS missing / rotated away) */
  url: string | null
  mode: ShareLinkMode
  allowDownload: boolean
  status: ShareLinkStatus
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
  lastViewedAt: string | null
  viewCount: number
  createdById: string
  createdByName: string | null
  itemId: string
  itemIdx: number
  batchId: string
  batchName: string | null
  templateName: string | null
  /** current version of the image (library thumbnails / lightbox, auth-gated /api/media) */
  thumbAssetId: string | null
  outputAssetId: string | null
}

export const SHARE_LIST_LIMIT = 200

function filterSql(filter: ShareListFilter, now: Date): SQL | undefined {
  switch (filter) {
    case "active":
      return and(
        isNull(shareLinks.revokedAt),
        or(isNull(shareLinks.expiresAt), sql`${shareLinks.expiresAt} > ${now}`),
        isNull(generationBatches.deletedAt)
      )
    case "expired":
      return and(
        isNull(shareLinks.revokedAt),
        isNotNull(shareLinks.expiresAt),
        lte(shareLinks.expiresAt, now)
      )
    case "revoked":
      return isNotNull(shareLinks.revokedAt)
    default:
      return undefined
  }
}

async function listRows(where: SQL | undefined, limit: number, tx: DbOrTx) {
  return tx
    .select({
      id: shareLinks.id,
      tokenHash: shareLinks.tokenHash,
      tokenEnc: shareLinks.tokenEnc,
      mode: shareLinks.mode,
      allowDownload: shareLinks.allowDownload,
      expiresAt: shareLinks.expiresAt,
      revokedAt: shareLinks.revokedAt,
      createdAt: shareLinks.createdAt,
      lastViewedAt: shareLinks.lastViewedAt,
      viewCount: shareLinks.viewCount,
      createdById: shareLinks.createdBy,
      createdByName: user.name,
      itemId: generationItems.id,
      itemIdx: generationItems.idx,
      itemStatus: generationItems.status,
      outputAssetId: generationItems.outputAssetId,
      thumbAssetId: generationItems.thumbAssetId,
      batchId: generationBatches.id,
      batchName: generationBatches.name,
      batchDeletedAt: generationBatches.deletedAt,
      templateName: promptTemplates.name,
    })
    .from(shareLinks)
    .innerJoin(generationItems, eq(generationItems.id, shareLinks.itemId))
    .innerJoin(generationBatches, eq(generationBatches.id, shareLinks.batchId))
    .leftJoin(
      promptTemplates,
      eq(promptTemplates.id, generationBatches.templateId)
    )
    .leftJoin(user, eq(user.id, shareLinks.createdBy))
    .where(where)
    .orderBy(desc(shareLinks.createdAt), desc(shareLinks.id))
    .limit(limit)
}

async function toViews(
  rows: Awaited<ReturnType<typeof listRows>>,
  tx: DbOrTx,
  now: Date
): Promise<ShareLinkView[]> {
  const current = await currentOutputs(
    rows.map((r) => ({
      id: r.itemId,
      outputAssetId: r.outputAssetId,
      thumbAssetId: r.thumbAssetId,
    })),
    tx
  )
  const outputIds = [...current.values()]
    .map((c) => c.outputAssetId)
    .filter((x): x is string => !!x)
  const live = new Set(
    outputIds.length === 0
      ? []
      : (
          await tx
            .select({ id: assets.id })
            .from(assets)
            .where(and(inArray(assets.id, outputIds), isNull(assets.deletedAt)))
        ).map((a) => a.id)
  )
  return rows.map((r) => {
    const cur = current.get(r.itemId)
    const outputAvailable = !!cur?.outputAssetId && live.has(cur.outputAssetId)
    const visible = outputAvailable && !r.batchDeletedAt
    return {
      id: r.id,
      url: linkUrl(r),
      mode: r.mode as ShareLinkMode,
      allowDownload: r.allowDownload,
      status: shareLinkStatus(
        {
          revokedAt: r.revokedAt,
          expiresAt: r.expiresAt,
          batchDeleted: !!r.batchDeletedAt,
          itemDone: r.itemStatus === "done",
          outputAvailable,
        },
        now
      ),
      expiresAt: r.expiresAt?.toISOString() ?? null,
      revokedAt: r.revokedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      lastViewedAt: r.lastViewedAt?.toISOString() ?? null,
      viewCount: r.viewCount,
      createdById: r.createdById,
      createdByName: r.createdByName,
      itemId: r.itemId,
      itemIdx: r.itemIdx,
      batchId: r.batchId,
      batchName: r.batchName,
      templateName: r.templateName,
      // a deleted batch: no thumbnail (the files are going away)
      thumbAssetId: visible ? (cur?.thumbAssetId ?? null) : null,
      outputAssetId: visible ? (cur?.outputAssetId ?? null) : null,
    }
  })
}

/** /library/shares: staff see their own links, admins every link; newest first. */
export async function listShareLinks(
  viewer: { id: string; role: "admin" | "staff" },
  opts: { filter?: ShareListFilter; limit?: number } = {},
  tx: DbOrTx = db,
  now = new Date()
): Promise<{ items: ShareLinkView[]; truncated: boolean }> {
  const limit = Math.max(1, Math.min(opts.limit ?? SHARE_LIST_LIMIT, 500))
  const rows = await listRows(
    and(
      viewer.role === "admin" ? undefined : eq(shareLinks.createdBy, viewer.id),
      filterSql(opts.filter ?? "all", now)
    ),
    limit + 1,
    tx
  )
  return {
    items: await toViews(rows.slice(0, limit), tx, now),
    truncated: rows.length > limit,
  }
}

/** Links of one image (share dialog): the actor must manage the item; staff see only their own links. */
export async function listItemShareLinks(
  actor: ShareActor,
  itemId: string,
  tx: DbOrTx = db,
  now = new Date()
): Promise<ShareLinkView[]> {
  await requireItem(actor, itemId, tx)
  const rows = await listRows(
    and(
      eq(shareLinks.itemId, itemId),
      isNull(shareLinks.revokedAt),
      actor.role === "admin" ? undefined : eq(shareLinks.createdBy, actor.id)
    ),
    SHARE_LINKS_PER_ITEM_MAX + 5,
    tx
  )
  return toViews(rows, tx, now)
}
