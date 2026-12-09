// Who may open a stored file (GET /api/media/[assetId]). Pure rule + a loader; framework-free.
// - admins: everything
// - shared library kinds (character, logo, preview): every signed-in user (the Kho is shared by the team)
// - other files: their owner, or everyone when the setting team_can_view is on (default, open-questions.md)
import type { AssetKind } from "@/server/db/enums"
import { getSetting } from "@/server/settings/app-settings"

/** Kinds that belong to the shared Kho (characters, logos, prompt previews). */
export const SHARED_ASSET_KINDS: ReadonlySet<AssetKind> = new Set([
  "character",
  "logo",
  "preview",
])

export function canViewAsset(
  viewer: { id: string; role: "admin" | "staff" },
  asset: { kind: string; ownerId: string | null },
  teamCanView: boolean
): boolean {
  if (viewer.role === "admin") return true
  if (SHARED_ASSET_KINDS.has(asset.kind as AssetKind)) return true
  if (asset.ownerId && asset.ownerId === viewer.id) return true
  return teamCanView
}

export async function canViewAssetNow(
  viewer: { id: string; role: "admin" | "staff" },
  asset: { kind: string; ownerId: string | null }
): Promise<boolean> {
  if (viewer.role === "admin") return true
  return canViewAsset(viewer, asset, await getSetting("team_can_view"))
}
