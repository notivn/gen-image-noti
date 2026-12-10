"use server"
// Kho actions (prompt templates, characters, backgrounds, logo presets, logo preview): requireUserForAction -> zod (shared schema)
// -> service in ONE transaction with its activity_log row -> ok()/fail() + revalidatePath. Prompt templates and logos
// are admin-only; characters and backgrounds may be added by staff (open-questions.md #4) and edited by their creator
// or an admin.
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { assets as t } from "@/lib/i18n/vi/assets"
import { studio as tStudio } from "@/lib/i18n/vi/studio"
import {
  createBackgroundSchema,
  createCharacterSchema,
  createCharacterTagsSchema,
  idOnlySchema,
  logoPresetSchema,
  logoPreviewSchema,
  restoreRevisionSchema,
  setTemplateActiveSchema,
  setTemplateStarSchema,
  promptTemplateSchema,
  renameCharacterTagSchema,
  updateBackgroundSchema,
  updateCharacterSchema,
  updateLogoPresetSchema,
  updatePromptTemplateSchema,
  uuidSchema,
} from "@/lib/schemas/assets"
import { zodFieldErrors } from "@/lib/schemas/auth"
import { actorOf } from "@/server/audit/activity"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import { withTx } from "@/server/db"
import { looksLikeSvg } from "@/server/image/logo-asset"
import { logoSampleSvg, renderLogoPreview } from "@/server/image/logo-preview"
import {
  createCharacter,
  deleteCharacter,
  updateCharacter,
  type CharacterActor,
} from "@/server/services/characters"
import {
  createBackground,
  deleteBackground,
  updateBackground,
} from "@/server/services/backgrounds"
import {
  createBackgroundTags,
  deleteBackgroundTag,
  renameBackgroundTag,
} from "@/server/services/background-tags"
import {
  createCharacterTags,
  deleteCharacterTag,
  renameCharacterTag,
} from "@/server/services/character-tags"
import {
  createLogoPreset,
  deleteLogoPreset,
  getLogoAsset,
  presetPlacement,
  setDefaultLogoPreset,
  updateLogoPreset,
} from "@/server/services/logo-presets"
import {
  createPromptTemplate,
  deletePromptTemplate,
  duplicatePromptTemplate,
  restorePromptTemplateRevision,
  setPromptTemplateActive,
  updatePromptTemplate,
} from "@/server/services/prompt-templates"
import { setTemplateStar } from "@/server/services/template-stars"
import { readAssetBuffer } from "@/server/storage/media-store"

function refreshKho(extra: string[] = []) {
  revalidatePath("/assets")
  revalidatePath("/")
  for (const p of extra) revalidatePath(p)
}

/** prompt templates live under Quản trị → Prompt mẫu (+ the Tạo ảnh picker and the overview checklist) */
function refreshPrompts(id?: string) {
  revalidatePath("/settings/prompts")
  revalidatePath("/")
  if (id) revalidatePath(`/settings/prompts/${id}`)
}

async function admin() {
  const s = await requireUserForAction({ role: "admin" })
  return { user: s.user, actor: actorOf(s.user) }
}

// ------------------------------------------------------------ prompt templates

export async function createPromptTemplateAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const { actor } = await admin()
    const parsed = promptTemplateSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) =>
      createPromptTemplate(tx, parsed.data, actor)
    )
    refreshPrompts()
    return ok(res, t.prompts.created)
  } catch (e) {
    return fail(toUserMessage(e, "assets.createPromptTemplate"))
  }
}

export async function updatePromptTemplateAction(
  input: unknown
): Promise<ActionResult<{ changed: boolean }>> {
  try {
    const { actor } = await admin()
    const parsed = updatePromptTemplateSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) =>
      updatePromptTemplate(tx, parsed.data, actor)
    )
    refreshPrompts(parsed.data.id)
    return ok(
      { changed: res.changed },
      res.changed ? t.prompts.saved : t.prompts.savedNoChange
    )
  } catch (e) {
    return fail(toUserMessage(e, "assets.updatePromptTemplate"))
  }
}

export async function setPromptTemplateActiveAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const { actor } = await admin()
    const parsed = setTemplateActiveSchema.parse(input)
    await withTx((tx) =>
      setPromptTemplateActive(tx, parsed.id, parsed.active, actor)
    )
    refreshPrompts(parsed.id)
    return ok(
      undefined,
      parsed.active ? t.prompts.activeOn : t.prompts.activeOff
    )
  } catch (e) {
    return fail(toUserMessage(e, "assets.setPromptTemplateActive"))
  }
}

/** /studio: star / unstar a template for the signed-in user (staff too; personal, so no activity row). */
export async function setTemplateStarAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const { user } = await requireUserForAction()
    const parsed = setTemplateStarSchema.parse(input)
    const found = await withTx((tx) =>
      setTemplateStar(tx, user.id, parsed.id, parsed.starred)
    )
    if (!found) return fail(tStudio.templates.starMissing)
    // no revalidatePath: the picker updates optimistically and /studio is rendered per request anyway
    return ok(undefined)
  } catch (e) {
    return fail(toUserMessage(e, "assets.setTemplateStar"))
  }
}

export async function duplicatePromptTemplateAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const { actor } = await admin()
    const { id } = idOnlySchema.parse(input)
    const res = await withTx((tx) => duplicatePromptTemplate(tx, id, actor))
    refreshPrompts()
    return ok(res, t.prompts.duplicated)
  } catch (e) {
    return fail(toUserMessage(e, "assets.duplicatePromptTemplate"))
  }
}

export async function deletePromptTemplateAction(
  input: unknown
): Promise<ActionResult<{ result: "deleted" | "archived" }>> {
  try {
    const { actor } = await admin()
    const { id } = idOnlySchema.parse(input)
    const res = await withTx((tx) => deletePromptTemplate(tx, id, actor))
    refreshPrompts(id)
    return ok(
      { result: res.result },
      res.result === "archived"
        ? t.prompts.archived(res.usedIn)
        : t.prompts.deleted
    )
  } catch (e) {
    return fail(toUserMessage(e, "assets.deletePromptTemplate"))
  }
}

export async function restorePromptTemplateRevisionAction(
  input: unknown
): Promise<ActionResult<{ changed: boolean }>> {
  try {
    const { actor } = await admin()
    const parsed = restoreRevisionSchema.parse(input)
    const res = await withTx((tx) =>
      restorePromptTemplateRevision(
        tx,
        parsed.templateId,
        parsed.revisionId,
        actor
      )
    )
    refreshPrompts(parsed.templateId)
    return ok(
      res,
      res.changed ? t.prompts.history.restored : t.prompts.savedNoChange
    )
  } catch (e) {
    return fail(toUserMessage(e, "assets.restorePromptTemplateRevision"))
  }
}

// ------------------------------------------------------------ characters

async function characterActor(): Promise<CharacterActor> {
  const s = await requireUserForAction()
  return { id: s.user.id, role: s.user.role, activity: actorOf(s.user) }
}

export async function createCharacterAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await characterActor()
    const parsed = createCharacterSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) => createCharacter(tx, parsed.data, actor))
    refreshKho()
    return ok(res, t.characters.created)
  } catch (e) {
    return fail(toUserMessage(e, "assets.createCharacter"))
  }
}

export async function updateCharacterAction(
  input: unknown
): Promise<ActionResult<{ changed: boolean }>> {
  try {
    const actor = await characterActor()
    const parsed = updateCharacterSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) => updateCharacter(tx, parsed.data, actor))
    refreshKho()
    return ok(res, t.characters.updated)
  } catch (e) {
    return fail(toUserMessage(e, "assets.updateCharacter"))
  }
}

export async function deleteCharacterAction(
  input: unknown
): Promise<ActionResult<{ result: "deleted" | "hidden" }>> {
  try {
    const actor = await characterActor()
    const { id } = idOnlySchema.parse(input)
    const res = await withTx((tx) => deleteCharacter(tx, id, actor))
    refreshKho()
    return ok(
      res,
      res.result === "hidden" ? t.characters.hidden : t.characters.deleted
    )
  } catch (e) {
    return fail(toUserMessage(e, "assets.deleteCharacter"))
  }
}

// ------------------------------------------------------------ character tags

export async function createCharacterTagsAction(
  input: unknown
): Promise<ActionResult<{ created: number }>> {
  try {
    const actor = await characterActor()
    const parsed = createCharacterTagsSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) =>
      createCharacterTags(tx, parsed.data.names, actor)
    )
    refreshKho(["/studio"])
    return ok(res, t.tags.created(res.created))
  } catch (e) {
    return fail(toUserMessage(e, "assets.createCharacterTags"))
  }
}

export async function renameCharacterTagAction(
  input: unknown
): Promise<ActionResult<{ changed: boolean }>> {
  try {
    const actor = await characterActor()
    const parsed = renameCharacterTagSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) => renameCharacterTag(tx, parsed.data, actor))
    refreshKho(["/studio"])
    return ok(res, t.tags.renamed)
  } catch (e) {
    return fail(toUserMessage(e, "assets.renameCharacterTag"))
  }
}

export async function deleteCharacterTagAction(
  input: unknown
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const actor = await characterActor()
    const { id } = idOnlySchema.parse(input)
    const res = await withTx((tx) => deleteCharacterTag(tx, id, actor))
    refreshKho(["/studio"])
    return ok(res, t.tags.deleted)
  } catch (e) {
    return fail(toUserMessage(e, "assets.deleteCharacterTag"))
  }
}

// ------------------------------------------------------------ backgrounds

export async function createBackgroundAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await characterActor()
    const parsed = createBackgroundSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) => createBackground(tx, parsed.data, actor))
    refreshKho()
    return ok(res, t.backgrounds.created)
  } catch (e) {
    return fail(toUserMessage(e, "assets.createBackground"))
  }
}

export async function updateBackgroundAction(
  input: unknown
): Promise<ActionResult<{ changed: boolean }>> {
  try {
    const actor = await characterActor()
    const parsed = updateBackgroundSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) => updateBackground(tx, parsed.data, actor))
    refreshKho()
    return ok(res, t.backgrounds.updated)
  } catch (e) {
    return fail(toUserMessage(e, "assets.updateBackground"))
  }
}

export async function deleteBackgroundAction(
  input: unknown
): Promise<ActionResult<{ result: "deleted" | "hidden" }>> {
  try {
    const actor = await characterActor()
    const { id } = idOnlySchema.parse(input)
    const res = await withTx((tx) => deleteBackground(tx, id, actor))
    refreshKho()
    return ok(
      res,
      res.result === "hidden" ? t.backgrounds.hidden : t.backgrounds.deleted
    )
  } catch (e) {
    return fail(toUserMessage(e, "assets.deleteBackground"))
  }
}

// ------------------------------------------------------------ background tags

export async function createBackgroundTagsAction(
  input: unknown
): Promise<ActionResult<{ created: number }>> {
  try {
    const actor = await characterActor()
    const parsed = createCharacterTagsSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) =>
      createBackgroundTags(tx, parsed.data.names, actor)
    )
    refreshKho(["/studio"])
    return ok(res, t.backgroundTags.created(res.created))
  } catch (e) {
    return fail(toUserMessage(e, "assets.createBackgroundTags"))
  }
}

export async function renameBackgroundTagAction(
  input: unknown
): Promise<ActionResult<{ changed: boolean }>> {
  try {
    const actor = await characterActor()
    const parsed = renameCharacterTagSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.prompts.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) =>
      renameBackgroundTag(tx, parsed.data, actor)
    )
    refreshKho(["/studio"])
    return ok(res, t.backgroundTags.renamed)
  } catch (e) {
    return fail(toUserMessage(e, "assets.renameBackgroundTag"))
  }
}

export async function deleteBackgroundTagAction(
  input: unknown
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const actor = await characterActor()
    const { id } = idOnlySchema.parse(input)
    const res = await withTx((tx) => deleteBackgroundTag(tx, id, actor))
    refreshKho(["/studio"])
    return ok(res, t.backgroundTags.deleted)
  } catch (e) {
    return fail(toUserMessage(e, "assets.deleteBackgroundTag"))
  }
}

// ------------------------------------------------------------ logo presets

export async function createLogoPresetAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const { actor } = await admin()
    const parsed = logoPresetSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.logos.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) => createLogoPreset(tx, parsed.data, actor))
    refreshKho()
    return ok(res, t.logos.created)
  } catch (e) {
    return fail(toUserMessage(e, "assets.createLogoPreset"))
  }
}

export async function updateLogoPresetAction(
  input: unknown
): Promise<ActionResult<{ changed: boolean }>> {
  try {
    const { actor } = await admin()
    const parsed = updateLogoPresetSchema.safeParse(input)
    if (!parsed.success)
      return fail(t.logos.invalid, zodFieldErrors(parsed.error))
    const res = await withTx((tx) => updateLogoPreset(tx, parsed.data, actor))
    refreshKho([`/assets/logos/${parsed.data.id}`])
    return ok(res, t.logos.saved)
  } catch (e) {
    return fail(toUserMessage(e, "assets.updateLogoPreset"))
  }
}

const setDefaultSchema = z.object({ id: uuidSchema, isDefault: z.boolean() })

export async function setDefaultLogoPresetAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const { actor } = await admin()
    const parsed = setDefaultSchema.parse(input)
    await withTx((tx) =>
      setDefaultLogoPreset(tx, parsed.id, parsed.isDefault, actor)
    )
    refreshKho()
    return ok(undefined)
  } catch (e) {
    return fail(toUserMessage(e, "assets.setDefaultLogoPreset"))
  }
}

export async function deleteLogoPresetAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const { actor } = await admin()
    const { id } = idOnlySchema.parse(input)
    await withTx((tx) => deleteLogoPreset(tx, id, actor))
    refreshKho()
    return ok(undefined, t.logos.deleted)
  } catch (e) {
    return fail(toUserMessage(e, "assets.deleteLogoPreset"))
  }
}

/** Test images are downscaled by the browser (<= 1600 px) to stay under the 1 MB server-action limit. */
const PREVIEW_TEST_MAX_BYTES = 900 * 1024

/**
 * "Xem ảnh thật": composite the logo on the sample (or on the user's test image, field `test`) with the export code.
 * FormData fields: `input` (JSON of logoPreviewSchema), optional `test` (image file). Nothing is stored.
 */
export async function renderLogoPreviewAction(
  form: FormData
): Promise<ActionResult<{ dataUrl: string; width: number; height: number }>> {
  try {
    await admin()
    const raw = form.get("input")
    const parsed = logoPreviewSchema.parse(
      JSON.parse(typeof raw === "string" ? raw : "{}")
    )
    const logoAsset = await getLogoAsset(parsed.assetId)
    const logo = logoAsset ? await readAssetBuffer(logoAsset.id) : null
    if (!logo) return fail(t.logos.assetInvalid)
    const test = form.get("test")
    let base: Buffer
    if (test instanceof File && test.size > 0) {
      if (test.size > PREVIEW_TEST_MAX_BYTES)
        return fail(t.uploadErrors.too_large)
      base = Buffer.from(await test.arrayBuffer())
      // test photos are raster only: an SVG would go straight to librsvg without the logo SVG checks
      if (looksLikeSvg(base)) return fail(t.uploadErrors.unsupported_format)
    } else {
      base = Buffer.from(logoSampleSvg(parsed.aspect).svg)
    }
    const out = await renderLogoPreview({
      base,
      logo,
      placement: presetPlacement(parsed),
    })
    return ok({
      dataUrl: `data:image/jpeg;base64,${out.buffer.toString("base64")}`,
      width: out.width,
      height: out.height,
    })
  } catch (e) {
    if (e instanceof Error && e.name === "AuthorizationError")
      return fail(toUserMessage(e))
    console.error("[assets.renderLogoPreview] failed:", safeErrorForLog(e))
    return fail(t.logos.preview.failed)
  }
}
