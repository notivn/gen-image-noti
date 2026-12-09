// Who may open a stored file (GET /api/media/[assetId]). Pure rule + a loader; framework-free.
// - master PNG and raw gateway output: never served (architecture.md §6), not even to admins
// - admins: everything else
// - shared library kinds (logo, preview, and a character image of a visible Kho character): every signed-in user
// - other files (incl. one-off / hidden character photos): their owner, or everyone when team_can_view is on
import { and, eq } from "drizzle-orm"

import { db } from "@/server/db"
import type { AssetKind } from "@/server/db/enums"
import { characters } from "@/server/db/schema"
import { getSetting } from "@/server/settings/app-settings"

/** Kinds that belong to the shared Kho (logos, prompt previews; characters only when visible in the Kho). */
export const SHARED_ASSET_KINDS: ReadonlySet<AssetKind> = new Set([
  "character",
  "logo",
  "preview",
])

/** Internal files: kept for re-rendering, never downloadable. */
export const NEVER_SERVED_KINDS: ReadonlySet<AssetKind> = new Set([
  "master",
  "raw",
])

export function canViewAsset(
  viewer: { id: string; role: "admin" | "staff" },
  asset: { kind: string; ownerId: string | null },
  teamCanView: boolean,
  /** character images: true when a visible (not hidden) Kho character uses this file */
  sharedCharacter = true
): boolean {
  const kind = asset.kind as AssetKind
  if (NEVER_SERVED_KINDS.has(kind)) return false
  if (viewer.role === "admin") return true
  if (SHARED_ASSET_KINDS.has(kind) && (kind !== "character" || sharedCharacter))
    return true
  if (asset.ownerId && asset.ownerId === viewer.id) return true
  return teamCanView
}

async function isVisibleCharacterAsset(assetId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: characters.id })
    .from(characters)
    .where(and(eq(characters.assetId, assetId), eq(characters.hidden, false)))
    .limit(1)
  return Boolean(row)
}

export async function canViewAssetNow(
  viewer: { id: string; role: "admin" | "staff" },
  asset: { id: string; kind: string; ownerId: string | null }
): Promise<boolean> {
  if (NEVER_SERVED_KINDS.has(asset.kind as AssetKind)) return false
  if (viewer.role === "admin") return true
  const sharedCharacter =
    asset.kind === "character" ? await isVisibleCharacterAsset(asset.id) : true
  return canViewAsset(
    viewer,
    asset,
    await getSetting("team_can_view"),
    sharedCharacter
  )
}
