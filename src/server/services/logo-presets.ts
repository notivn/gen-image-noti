// Logo presets of the Kho (product.md §4.5): a `logo` asset + its free position on the image (center x / y, nearest
// 6x6 cell kept for labels and older code), opacity, scale, padding, and
// at most one default preset. Replacing / deleting keeps the old logo asset (output_versions snapshots point at it).
// Admin-only writes (open-questions.md #4: staff do not add logos). Framework-free; every
// write takes the caller's transaction and writes its activity_log row in it.
import { and, asc, desc, eq, isNull, ne } from "drizzle-orm"

import { nearestCell, roundUnit, type LogoPlacement } from "@/lib/logo-grid"
import type { ActivityActor } from "@/server/audit/activity"
import { logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { db, type DbOrTx } from "@/server/db"
import { assets, logoPresets } from "@/server/db/schema"
import { assets as t } from "@/lib/i18n/vi/assets"
import type {
  LogoPresetInput,
  UpdateLogoPresetInput,
} from "@/lib/schemas/assets"

export interface LogoPresetItem {
  id: string
  name: string
  assetId: string
  /** intrinsic size of the stored (trimmed) logo PNG */
  logoWidth: number
  logoHeight: number
  /** nearest 6x6 cell of the logo center */
  row: number
  col: number
  /** logo center, fraction of the image; null = centered in cell (row, col) (presets saved before free placement) */
  x: number | null
  y: number | null
  opacity: number
  scale: number
  padding: number
  isDefault: boolean
  updatedAt: string
}

/** Placement of an editor / preview input as used by src/lib/logo-grid.ts and src/server/image/logo.ts. */
export function presetPlacement(p: {
  x: number
  y: number
  opacity: number
  scale: number
  padding: number
}): LogoPlacement {
  return {
    ...nearestCell(p.x, p.y),
    x: roundUnit(p.x),
    y: roundUnit(p.y),
    opacity: p.opacity,
    scale: p.scale,
    padding: Math.min(0.4, p.padding),
  }
}

const presetColumns = {
  id: logoPresets.id,
  name: logoPresets.name,
  assetId: logoPresets.assetId,
  logoWidth: assets.width,
  logoHeight: assets.height,
  row: logoPresets.cellRow,
  col: logoPresets.cellCol,
  x: logoPresets.posX,
  y: logoPresets.posY,
  opacity: logoPresets.opacity,
  scale: logoPresets.scale,
  padding: logoPresets.padding,
  isDefault: logoPresets.isDefault,
  updatedAt: logoPresets.updatedAt,
}

function toItem(r: {
  logoWidth: number | null
  logoHeight: number | null
  updatedAt: Date
  [k: string]: unknown
}): LogoPresetItem {
  return {
    ...(r as unknown as LogoPresetItem),
    logoWidth: r.logoWidth ?? 1,
    logoHeight: r.logoHeight ?? 1,
    updatedAt: r.updatedAt.toISOString(),
  }
}

/** Default first, then by name. */
export async function listLogoPresetItems(
  tx: DbOrTx = db
): Promise<LogoPresetItem[]> {
  const rows = await tx
    .select(presetColumns)
    .from(logoPresets)
    .innerJoin(assets, eq(assets.id, logoPresets.assetId))
    .orderBy(desc(logoPresets.isDefault), asc(logoPresets.name))
  return rows.map(toItem)
}

export async function getLogoPreset(
  id: string,
  tx: DbOrTx = db
): Promise<LogoPresetItem | null> {
  const [row] = await tx
    .select(presetColumns)
    .from(logoPresets)
    .innerJoin(assets, eq(assets.id, logoPresets.assetId))
    .where(eq(logoPresets.id, id))
    .limit(1)
  return row ? toItem(row) : null
}

/** A live `logo` asset (what the upload route stored). */
export async function getLogoAsset(
  assetId: string,
  tx: DbOrTx = db
): Promise<{ id: string; width: number; height: number } | null> {
  const [row] = await tx
    .select({ id: assets.id, width: assets.width, height: assets.height })
    .from(assets)
    .where(
      and(
        eq(assets.id, assetId),
        eq(assets.kind, "logo"),
        isNull(assets.deletedAt)
      )
    )
    .limit(1)
  if (!row) return null
  return { id: row.id, width: row.width ?? 1, height: row.height ?? 1 }
}

async function assertLogoAsset(tx: DbOrTx, assetId: string) {
  if (!(await getLogoAsset(assetId, tx)))
    throw new UserFacingError(t.logos.assetInvalid)
}

/** Only one default: clearing the others first keeps the partial unique index happy. */
async function clearDefault(tx: DbOrTx, exceptId?: string) {
  await tx
    .update(logoPresets)
    .set({ isDefault: false })
    .where(
      exceptId
        ? and(eq(logoPresets.isDefault, true), ne(logoPresets.id, exceptId))
        : eq(logoPresets.isDefault, true)
    )
}

function values(input: LogoPresetInput) {
  const cell = nearestCell(input.x, input.y)
  return {
    name: input.name,
    assetId: input.assetId,
    cellRow: cell.row,
    cellCol: cell.col,
    posX: roundUnit(input.x),
    posY: roundUnit(input.y),
    opacity: input.opacity,
    scale: input.scale,
    padding: input.padding,
    isDefault: input.isDefault,
  }
}

export async function createLogoPreset(
  tx: DbOrTx,
  input: LogoPresetInput,
  actor: ActivityActor
): Promise<{ id: string }> {
  await assertLogoAsset(tx, input.assetId)
  if (input.isDefault) await clearDefault(tx)
  const [row] = await tx
    .insert(logoPresets)
    .values({ ...values(input), createdBy: actor.id })
    .returning({ id: logoPresets.id })
  await logActivity(tx, {
    actor,
    action: "logo_preset.create",
    target: { type: "logo_preset", id: row!.id, label: input.name },
    metadata: {
      position: [roundUnit(input.x), roundUnit(input.y)],
      opacity: input.opacity,
      scale: input.scale,
      padding: input.padding,
      isDefault: input.isDefault,
    },
  })
  return { id: row!.id }
}

export async function updateLogoPreset(
  tx: DbOrTx,
  input: UpdateLogoPresetInput,
  actor: ActivityActor
): Promise<{ changed: boolean }> {
  const [row] = await tx
    .select()
    .from(logoPresets)
    .where(eq(logoPresets.id, input.id))
    .for("update")
    .limit(1)
  if (!row) throw new UserFacingError(t.logos.notFound)
  const next = values(input)
  const before = {
    name: row.name,
    assetId: row.assetId,
    cellRow: row.cellRow,
    cellCol: row.cellCol,
    posX: row.posX,
    posY: row.posY,
    opacity: row.opacity,
    scale: row.scale,
    padding: row.padding,
    isDefault: row.isDefault,
  }
  const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
    (k) => before[k] !== next[k]
  )
  if (changed.length === 0) return { changed: false }
  if (input.assetId !== row.assetId) await assertLogoAsset(tx, input.assetId)
  if (input.isDefault && !row.isDefault) await clearDefault(tx, row.id)
  await tx
    .update(logoPresets)
    .set({ ...next, updatedAt: new Date() })
    .where(eq(logoPresets.id, input.id))
  await logActivity(tx, {
    actor,
    action: "logo_preset.update",
    target: { type: "logo_preset", id: row.id, label: input.name },
    metadata: {
      fields: changed,
      before: Object.fromEntries(changed.map((k) => [k, before[k]])),
    },
  })
  return { changed: true }
}

export async function setDefaultLogoPreset(
  tx: DbOrTx,
  id: string,
  isDefault: boolean,
  actor: ActivityActor
): Promise<void> {
  const [row] = await tx
    .select({ name: logoPresets.name, isDefault: logoPresets.isDefault })
    .from(logoPresets)
    .where(eq(logoPresets.id, id))
    .for("update")
    .limit(1)
  if (!row) throw new UserFacingError(t.logos.notFound)
  if (row.isDefault === isDefault) return
  if (isDefault) await clearDefault(tx, id)
  await tx
    .update(logoPresets)
    .set({ isDefault, updatedAt: new Date() })
    .where(eq(logoPresets.id, id))
  await logActivity(tx, {
    actor,
    action: "logo_preset.update",
    target: { type: "logo_preset", id, label: row.name },
    metadata: { fields: ["isDefault"], before: { isDefault: row.isDefault } },
  })
}

/**
 * Batches / items / versions reference presets with ON DELETE SET NULL; rendered images keep their logo. The logo
 * asset itself is kept (tiny, and output_versions.logo_config snapshots point at it).
 */
export async function deleteLogoPreset(
  tx: DbOrTx,
  id: string,
  actor: ActivityActor
): Promise<void> {
  const [row] = await tx
    .delete(logoPresets)
    .where(eq(logoPresets.id, id))
    .returning({ name: logoPresets.name, assetId: logoPresets.assetId })
  if (!row) throw new UserFacingError(t.logos.notFound)
  await logActivity(tx, {
    actor,
    action: "logo_preset.delete",
    target: { type: "logo_preset", id, label: row.name },
  })
}
