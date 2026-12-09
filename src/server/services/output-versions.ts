// Output versions of a finished image (product.md §4.5): the logo presets offered after generation, "remove logo" and
// "use this version". The newest output_versions row of an item is the version shown and downloaded (currentOutputs in
// ./library.ts); remove / select append a row pointing at existing files. Rendering a NEW logo version (sharp, image
// pipeline) lives in ./output-versions-render.ts so that pages which only read never load the pipeline.
import { and, asc, eq, isNull } from "drizzle-orm"

import { library as t } from "@/lib/i18n/vi/library"
import { logoPlacementSchema, type LogoPlacement } from "@/lib/logo-grid"
import { actorOf, logActivity } from "@/server/audit/activity"
import { db, withTx, type DbOrTx } from "@/server/db"
import { assets, logoPresets, outputVersions } from "@/server/db/schema"

import {
  currentOutputs,
  LibraryError,
  requireManagedItems,
  type LibraryActor,
} from "./library"

export interface LogoPresetOption {
  id: string
  name: string
  logoAssetId: string
  /** intrinsic logo size (for the preview; only the aspect ratio matters) */
  logoWidth: number | null
  logoHeight: number | null
  placement: LogoPlacement
  isDefault: boolean
}

/** Preset row -> placement accepted by the pipeline (DB allows padding up to 0.5, the grid caps it at 0.4). */
export function presetPlacement(p: {
  cellRow: number
  cellCol: number
  opacity: number
  scale: number
  padding: number
}): LogoPlacement {
  return logoPlacementSchema.parse({
    row: p.cellRow,
    col: p.cellCol,
    opacity: Math.min(1, Math.max(0, Number(p.opacity))),
    scale: Math.min(1, Math.max(0.1, Number(p.scale))),
    padding: Math.min(0.4, Math.max(0, Number(p.padding))),
  })
}

/** Logo presets of the Kho with what the apply dialog needs to draw an exact preview. */
export async function listLogoPresetOptions(
  tx: DbOrTx = db
): Promise<LogoPresetOption[]> {
  const rows = await tx
    .select({
      id: logoPresets.id,
      name: logoPresets.name,
      logoAssetId: logoPresets.assetId,
      cellRow: logoPresets.cellRow,
      cellCol: logoPresets.cellCol,
      opacity: logoPresets.opacity,
      scale: logoPresets.scale,
      padding: logoPresets.padding,
      isDefault: logoPresets.isDefault,
      logoWidth: assets.width,
      logoHeight: assets.height,
    })
    .from(logoPresets)
    .innerJoin(
      assets,
      and(eq(assets.id, logoPresets.assetId), isNull(assets.deletedAt))
    )
    .orderBy(asc(logoPresets.name))
  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      logoAssetId: r.logoAssetId,
      logoWidth: r.logoWidth,
      logoHeight: r.logoHeight,
      placement: presetPlacement(r),
      isDefault: r.isDefault,
    }))
    .sort(
      (a, b) =>
        Number(b.isDefault) - Number(a.isDefault) ||
        a.name.localeCompare(b.name, "vi")
    )
}

/** Show the original (no logo) again for these items: appends a 'plain' row where the current version has a logo. */
export async function removeLogo(
  actor: LibraryActor,
  itemIds: string[]
): Promise<{ removed: number }> {
  return withTx(async (tx) => {
    const items = await requireManagedItems(actor, itemIds, tx)
    const current = await currentOutputs(items, tx)
    const targets = items.filter(
      (i) => i.outputAssetId && current.get(i.id)?.kind === "logo"
    )
    if (targets.length > 0) {
      await tx.insert(outputVersions).values(
        targets.map((i) => ({
          itemId: i.id,
          kind: "plain" as const,
          logoConfig: null,
          outputAssetId: i.outputAssetId!,
        }))
      )
      await logActivity(tx, {
        actor: actorOf(actor),
        action: "output.logo.remove",
        target: { type: "generation_item", id: targets[0]!.id },
        metadata: { itemIds: targets.map((i) => i.id) },
      })
    }
    return { removed: targets.length }
  })
}

/** Make an existing version (or "plain") the current one by appending a row that points at its files. */
export async function selectVersion(
  actor: LibraryActor,
  itemId: string,
  version: string
): Promise<void> {
  if (version === "plain") {
    await withTx(async (tx) => {
      const [item] = await requireManagedItems(actor, [itemId], tx)
      if (!item?.outputAssetId)
        throw new LibraryError("invalid_state", t.errors.notDone)
      const current = (await currentOutputs([item], tx)).get(item.id)
      if (current?.kind !== "logo") return
      await tx.insert(outputVersions).values({
        itemId,
        kind: "plain",
        logoConfig: null,
        outputAssetId: item.outputAssetId,
      })
      await logActivity(tx, {
        actor: actorOf(actor),
        action: "output.logo.remove",
        target: { type: "generation_item", id: itemId },
      })
    })
    return
  }
  await withTx(async (tx) => {
    const [item] = await requireManagedItems(actor, [itemId], tx)
    if (!item?.outputAssetId)
      throw new LibraryError("invalid_state", t.errors.notDone)
    const [row] = await tx
      .select()
      .from(outputVersions)
      .where(
        and(
          eq(outputVersions.id, version),
          eq(outputVersions.itemId, itemId),
          eq(outputVersions.kind, "logo")
        )
      )
      .limit(1)
    if (!row) throw new LibraryError("not_found", t.errors.versionNotFound)
    const current = (await currentOutputs([item], tx)).get(item.id)
    if (current?.outputAssetId === row.outputAssetId) return
    await tx.insert(outputVersions).values({
      itemId,
      kind: "logo",
      logoConfig: row.logoConfig,
      outputAssetId: row.outputAssetId,
    })
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "output.logo.apply",
      target: { type: "generation_item", id: itemId },
      metadata: { reusedVersionId: row.id },
    })
  })
}
