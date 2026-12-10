// The one access rule of a share link, as a pure function (exhaustively unit-tested). Both the public page /s/<token>
// and the image route /s/<token>/image call it on EVERY request with the link's current row + the viewer.
// Order matters: anything that makes the link dead (unknown, revoked, expired, image / batch deleted, creator banned)
// answers "gone" BEFORE the mode is looked at, so a dead link never reveals which mode it had. "login" / "password"
// are only ever answered for a live link (the visitor already holds its 256-bit token).
import type { ShareLinkMode } from "@/server/db/enums"
import type { ShareLinkStatus } from "@/lib/schemas/share-links"

export interface ShareLinkState {
  mode: ShareLinkMode
  revokedAt: Date | null
  expiresAt: Date | null
  /** the batch was soft deleted ("Xoá lô", retention) */
  batchDeleted: boolean
  /** the item is "done" */
  itemDone: boolean
  /** the item's current output is a live (not soft-deleted) exported JPG */
  outputAvailable: boolean
  /** the creator still exists and is not banned */
  creatorActive: boolean
}

export interface ShareViewer {
  /** a valid app session (any role) */
  signedIn: boolean
  /** a valid unlock cookie for this link + access version (mode "password") */
  unlocked: boolean
}

/** ok = show the image; gone = the generic "link không còn hiệu lực" 404; login / password = ask for it first */
export type ShareAccess = "ok" | "gone" | "login" | "password"

/** Not revoked, not expired (expiry is exclusive: at expires_at the link is dead). */
export function isShareLinkLive(link: ShareLinkState, now: Date): boolean {
  if (link.revokedAt) return false
  if (link.expiresAt && link.expiresAt.getTime() <= now.getTime()) return false
  return (
    !link.batchDeleted &&
    link.itemDone &&
    link.outputAvailable &&
    link.creatorActive
  )
}

export function decideShareAccess(
  link: ShareLinkState | null,
  viewer: ShareViewer,
  now: Date
): ShareAccess {
  if (!link || !isShareLinkLive(link, now)) return "gone"
  switch (link.mode) {
    case "public":
      return "ok"
    case "account":
      return viewer.signedIn ? "ok" : "login"
    case "password":
      return viewer.unlocked ? "ok" : "password"
    default:
      // unknown mode (corrupted row): fail closed
      return "gone"
  }
}

/** Status shown on /library/shares (revoked wins over expired, a deleted image over both being "active"). */
export function shareLinkStatus(
  link: Pick<
    ShareLinkState,
    "revokedAt" | "expiresAt" | "batchDeleted" | "itemDone" | "outputAvailable"
  >,
  now: Date
): ShareLinkStatus {
  if (link.revokedAt) return "revoked"
  if (link.expiresAt && link.expiresAt.getTime() <= now.getTime())
    return "expired"
  if (link.batchDeleted || !link.itemDone || !link.outputAvailable)
    return "unavailable"
  return "active"
}
