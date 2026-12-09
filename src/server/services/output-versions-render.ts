// Render a NEW logo version of finished images (product.md §4.5): every version is rendered from the clean master PNG
// by the image pipeline (renderFromMaster), never from the exported JPG, and stored as a new output_versions row + a new
// JPG and WebP thumbnail asset; it becomes the current version. Kept apart from ./output-versions.ts because it loads
// the sharp pipeline (only the batch page's "Chèn logo" action needs it).
import { eq } from "drizzle-orm"

import { library as t } from "@/lib/i18n/vi/library"
import { logoPlacementSchema } from "@/lib/logo-grid"
import type { ApplyLogoInput } from "@/lib/schemas/library"
import { actorOf, logActivity } from "@/server/audit/activity"
import { db, withTx, type DbOrTx } from "@/server/db"
import { logoPresets, outputVersions } from "@/server/db/schema"
import { exifSeedFor } from "@/server/generation/enqueue"
import { renderFromMaster, type ExifOptions } from "@/server/image/pipeline"
import { getSetting } from "@/server/settings/app-settings"
import { readAssetBuffer, saveAsset } from "@/server/storage/media-store"

import {
  LibraryError,
  requireManagedItems,
  type LibraryActor,
  type LogoVersionConfig,
} from "./library"
import { presetPlacement } from "./output-versions"

/**
 * EXIF options of a re-render: the batch seed of the generation package (exifSeedFor) + item index + "now" = batch
 * creation, so every version of an item gets the same phone and capture time.
 */
export async function exifOptionsFor(
  item: { batchId: string; idx: number; batchCreatedAt: Date },
  tx: DbOrTx = db
): Promise<{ exif: ExifOptions; jpgQuality: number }> {
  const ip = await getSetting("image_processing", tx)
  return {
    exif: {
      ...(ip.phoneDevices && ip.phoneDevices.length > 0
        ? { devices: ip.phoneDevices }
        : {}),
      daysBack: ip.exifDaysBack,
      seed: exifSeedFor(item.batchId),
      sequence: item.idx,
      now: item.batchCreatedAt,
      timeZone: process.env.APP_TIMEZONE || undefined,
    },
    jpgQuality: ip.jpgQuality,
  }
}

/**
 * Render a logo version of each item from its master and make it the current version. All items must be finished,
 * manageable by the actor and still have their master PNG. Rendering happens before the transaction (slow, CPU);
 * the rows + files are committed together with the activity log.
 */
export async function applyLogo(
  actor: LibraryActor,
  input: ApplyLogoInput
): Promise<{ applied: number; versionIds: string[] }> {
  const items = await requireManagedItems(actor, input.itemIds)
  if (items.some((i) => i.status !== "done" || !i.outputAssetId))
    throw new LibraryError("invalid_state", t.errors.notDone)
  if (items.some((i) => !i.masterAssetId))
    throw new LibraryError("no_master", t.errors.noMaster)

  const [preset] = await db
    .select()
    .from(logoPresets)
    .where(eq(logoPresets.id, input.presetId))
    .limit(1)
  if (!preset)
    throw new LibraryError("preset_not_found", t.errors.presetNotFound)
  const logoPng = await readAssetBuffer(preset.assetId)
  if (!logoPng) throw new LibraryError("logo_missing", t.errors.logoFileMissing)

  let placement = presetPlacement(preset)
  // admins may move the logo / change its opacity for this render (staff: preset only, product.md §4.5)
  if (input.override && actor.role === "admin") {
    placement = logoPlacementSchema.parse({ ...placement, ...input.override })
  }

  const rendered: {
    item: (typeof items)[number]
    jpg: Buffer
    fileName: string
    thumb: Buffer
    width: number
    height: number
  }[] = []
  for (const item of items) {
    const master = await readAssetBuffer(item.masterAssetId!)
    if (!master) throw new LibraryError("no_master", t.errors.noMaster)
    const { exif, jpgQuality } = await exifOptionsFor(item)
    try {
      const out = await renderFromMaster(master, {
        logo: { png: logoPng, placement },
        exif,
        jpgQuality,
      })
      rendered.push({
        item,
        jpg: out.jpg.buffer,
        fileName: out.jpg.fileName,
        thumb: out.thumb.buffer,
        width: out.width,
        height: out.height,
      })
    } catch (e) {
      console.error(
        "[output-versions] render failed:",
        e instanceof Error ? e.message : String(e)
      )
      throw new LibraryError("render_failed", t.errors.renderFailed)
    }
  }

  return withTx(async (tx) => {
    const versionIds: string[] = []
    for (const r of rendered) {
      const ownerId = r.item.ownerId
      const jpg = await saveAsset(
        {
          buffer: r.jpg,
          kind: "output",
          mime: "image/jpeg",
          width: r.width,
          height: r.height,
          ownerId,
          downloadName: r.fileName,
        },
        tx
      )
      const thumb = await saveAsset(
        { buffer: r.thumb, kind: "thumb", mime: "image/webp", ownerId },
        tx
      )
      const logoConfig: LogoVersionConfig = {
        presetId: preset.id,
        presetName: preset.name,
        logoAssetId: preset.assetId,
        placement,
        thumbAssetId: thumb.id,
      }
      const [row] = await tx
        .insert(outputVersions)
        .values({
          itemId: r.item.id,
          kind: "logo",
          logoConfig: logoConfig as Record<string, unknown>,
          outputAssetId: jpg.id,
        })
        .returning({ id: outputVersions.id })
      versionIds.push(row!.id)
    }
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "output.logo.apply",
      target: { type: "logo_preset", id: preset.id, label: preset.name },
      metadata: {
        itemIds: items.map((i) => i.id),
        placement,
        override: Boolean(input.override && actor.role === "admin"),
      },
    })
    return { applied: rendered.length, versionIds }
  })
}
