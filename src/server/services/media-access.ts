// Who may open a stored file (GET /api/media/[assetId]). Pure rule + a loader; framework-free.
// - master PNG and raw gateway output: never served (architecture.md §6), not even to admins
// - admins: everything else
// - shared library kinds (logo, preview, and a character / background image of a visible Kho entry): every signed-in
//   user
// - other files (incl. one-off / hidden character or background photos): their owner, or everyone when team_can_view is on
import { and, eq, or } from "drizzle-orm"

import { db } from "@/server/db"
import type { AssetKind } from "@/server/db/enums"
import {
  backgroundImages,
  backgrounds,
  characterImages,
  characters,
} from "@/server/db/schema"
import { getSetting } from "@/server/settings/app-settings"

/** Kinds that belong to the shared Kho (logos, prompt previews; characters / backgrounds only when visible). */
export const SHARED_ASSET_KINDS: ReadonlySet<AssetKind> = new Set([
  "character",
  "background",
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
  /** character / background images: true when a visible (not hidden) Kho entry uses this file */
  sharedCharacter = true
): boolean {
  const kind = asset.kind as AssetKind
  if (NEVER_SERVED_KINDS.has(kind)) return false
  if (viewer.role === "admin") return true
  if (
    SHARED_ASSET_KINDS.has(kind) &&
    ((kind !== "character" && kind !== "background") || sharedCharacter)
  )
    return true
  if (asset.ownerId && asset.ownerId === viewer.id) return true
  return teamCanView
}

async function isVisibleCharacterAsset(assetId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: characters.id })
    .from(characters)
    .leftJoin(characterImages, eq(characterImages.characterId, characters.id))
    .where(
      and(
        eq(characters.hidden, false),
        or(
          eq(characters.assetId, assetId),
          eq(characterImages.assetId, assetId)
        )
      )
    )
    .limit(1)
  return Boolean(row)
}

async function isVisibleBackgroundAsset(assetId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: backgrounds.id })
    .from(backgrounds)
    .leftJoin(
      backgroundImages,
      eq(backgroundImages.backgroundId, backgrounds.id)
    )
    .where(
      and(
        eq(backgrounds.hidden, false),
        or(
          eq(backgrounds.assetId, assetId),
          eq(backgroundImages.assetId, assetId)
        )
      )
    )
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
    asset.kind === "character"
      ? await isVisibleCharacterAsset(asset.id)
      : asset.kind === "background"
        ? await isVisibleBackgroundAsset(asset.id)
        : true
  return canViewAsset(
    viewer,
    asset,
    await getSetting("team_can_view"),
    sharedCharacter
  )
}
