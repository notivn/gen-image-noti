"use client"

// The /studio form (product.md §4.1-4.3, ugc-compose.md), laid out like a photo editor:
// - column 1, canvas: the one photo centred in a fixed-height stage, its tools (Tô đồ vật, Đổi ảnh, Bỏ ảnh) in a
//   toolbar;
// - column 2: "Thành phần" (a compact slot per add-on: Prompt mẫu, Nhân vật, Ảnh nền; each opens its picker in a
//   dialog) + the text block (Ghi chú thêm / Mô tả ảnh tạo ra, both with quick chips);
// - column 3, settings panel ("Xuất ảnh": count, aspect, advanced) ending in the bar with the page's single brand
//   button.
// Both modes share this exact layout. Phones: one column in that order + a sticky bottom bar ("8 ảnh · 4:5 · Tự
// động" + "Tạo 8 ảnh"); lg: columns 1 and 2 stacked on the left, the settings panel a sticky inspector on the right
// (its body scrolls, the bar is its footer); xl: three columns.
// Starred prompt templates come first (per user, toggled in the picker, saved through `starAction`).
// "Ghép UGC" may hold up to COMPOSE_PRODUCTS_MAX product photos (áo, quần, túi, giày...): a strip of tiles over the
// canvas picks which one is on it; each has its own painted area (required for every one when there are 2+) and an
// optional short name.
// Modes share count / aspect / provider / logo; photos, masks and templates are kept per mode. The draft survives a
// reload (sessionStorage) and leaving the page while a photo uploads asks for confirmation.
// `prefill.batch` ("Tạo lại với cài đặt này", /studio?from=<id>) fills every field from an old batch, including the
// already uploaded photo, its painted mask (restored as the painter's base layer) and the character. Notices (draft
// restored, pre-filled, inputs that could not be reused) are inline and dismissible, never a toast over the
// sticky bar.
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Alert02Icon,
  ArrowDown01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Image01Icon,
  InformationCircleIcon,
  NoteEditIcon,
  PaintBrush04Icon,
  TextIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { EmptyState, SegmentedControl } from "@/components/app"
import { MaskPainter, type MaskDraft } from "@/components/mask-painter"
import { emptyHistory } from "@/components/mask-painter/mask-math"
import {
  ImageUploadField,
  uploadImage,
  UploadClientError,
  type UploadedImage,
} from "@/components/upload"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { ActionResult } from "@/lib/action-result"
import { common as tCommon } from "@/lib/i18n/vi/common"
import { studio } from "@/lib/i18n/vi/studio"
import {
  ASPECT_RATIOS,
  COMPOSE_PRODUCTS_MAX,
  createBatchSchema,
  GENERATION_TEXT_MAX,
  PRODUCT_LABEL_MAX,
  PROVIDER_PREFS,
} from "@/lib/schemas/generation"
import type { AspectRatio, ProviderPref } from "@/server/db/enums"
import type {
  PrefillMissing,
  StudioBatchPrefill,
  StudioData,
  StudioTemplate,
} from "@/server/generation/studio-data"

import { PROMPTS_HREF } from "@/components/assets/prompt-routes"

import { AssetSlot, PickerDialog } from "./asset-slot"
import { CharacterPicker, type CharacterChoice } from "./character-picker"
import { CountPicker } from "./count-picker"
import { estimateMinutes } from "./estimate"
import { FormSection } from "./form-section"
import { InspectorBar, Panel, PanelHeader } from "@/components/app/panel"
import { LogoPicker } from "./logo-picker"
import { ProductStrip } from "./product-strip"
import { TemplatePicker } from "./template-picker"

export type StudioMode = "feedback" | "compose"

export interface StudioPrefill {
  templateId: string | null
  count: number | null
  characterId: string | null
  backgroundId?: string | null
  /** ?from=<batchId> was given (batch = null: not found / not visible) */
  fromBatchId?: string | null
  batch?: StudioBatchPrefill | null
}

type Notice =
  | { kind: "restored" }
  | { kind: "prefill"; missing: PrefillMissing[] }
  | { kind: "notFound" }

interface PhotoState {
  image: UploadedImage | null
  mask: { assetId: string; url: string } | null
  maskDraft: MaskDraft | null
  templateId: string | null
}

/** one product of "Ghép UGC" (`key` only identifies it on this page) */
interface ProductPhoto {
  key: string
  image: UploadedImage | null
  mask: { assetId: string; url: string } | null
  maskDraft: MaskDraft | null
  label: string
}

type StoredProduct = Omit<ProductPhoto, "key" | "maskDraft">

interface ComposeState {
  /** at least one; only the last one may still be without a photo */
  products: ProductPhoto[]
  /** the product on the canvas */
  active: number
  templateId: string | null
}

interface DraftV1 {
  v: 1
  feedback: Omit<PhotoState, "maskDraft">
  /** first product + the compose template (drafts from before several products) */
  compose: Omit<PhotoState, "maskDraft">
  /** added later: every compose product */
  products?: StoredProduct[]
  activeProduct?: number
  note: string
  scene: string
  character: CharacterChoice
  saveCharacter: boolean
  characterName: string
  /** added later: older drafts have none */
  background?: CharacterChoice
  saveBackground?: boolean
  backgroundName?: string
  count: number
  aspect: AspectRatio
  providerPref: ProviderPref
  logoPresetId: string | null
}

const DRAFT_KEY = "gen-image:studio-draft:v1"

function firstTemplate(templates: StudioTemplate[], mode: StudioMode) {
  return templates.find((t) => t.mode === mode && t.active) ?? null
}

function restoreMask(p: Omit<PhotoState, "maskDraft">): PhotoState {
  return {
    ...p,
    maskDraft: p.mask ? { history: emptyHistory(), baseUrl: p.mask.url } : null,
  }
}

let productSeq = 0
const newProductKey = () => `product-${++productSeq}`

function toProduct(p: StoredProduct): ProductPhoto {
  return {
    key: newProductKey(),
    image: p.image ?? null,
    mask: p.mask ?? null,
    label: p.label ?? "",
    maskDraft: p.mask ? { history: emptyHistory(), baseUrl: p.mask.url } : null,
  }
}

const emptyProduct = (): ProductPhoto =>
  toProduct({ image: null, mask: null, label: "" })

/** Compose state: the old batch's products when it was a compose batch, else one empty product. */
function initialCompose(
  data: StudioData,
  prefillTemplate: StudioTemplate | null,
  batch: StudioBatchPrefill | null | undefined
): ComposeState {
  const { templateId } = initialPhoto("compose", data, prefillTemplate, batch)
  const stored: StoredProduct[] =
    batch?.mode === "compose"
      ? batch.products.length > 0
        ? batch.products
        : batch.image
          ? [{ image: batch.image, mask: batch.mask, label: "" }]
          : []
      : []
  return {
    products: stored.length > 0 ? stored.map(toProduct) : [emptyProduct()],
    active: 0,
    templateId,
  }
}

/** Photo state of one mode: from the old batch when it was made in that mode, else empty + the mode's template. */
function initialPhoto(
  forMode: StudioMode,
  data: StudioData,
  prefillTemplate: StudioTemplate | null,
  batch: StudioBatchPrefill | null | undefined
): PhotoState {
  if (batch && batch.mode === forMode)
    return restoreMask({
      image: batch.image,
      mask: batch.mask,
      templateId: batch.templateId,
    })
  return {
    image: null,
    mask: null,
    maskDraft: null,
    templateId:
      prefillTemplate?.mode === forMode
        ? prefillTemplate.id
        : (firstTemplate(data.templates, forMode)?.id ?? null),
  }
}

const MISSING_TEXT: Record<PrefillMissing, string> = {
  photo: studio.prefill.photoMissing,
  mask: studio.prefill.maskMissing,
  character: studio.prefill.characterMissing,
  background: studio.prefill.backgroundMissing,
  template: studio.prefill.templateMissing,
  logo: studio.prefill.logoMissing,
}

export function StudioForm({
  mode,
  data,
  isAdmin,
  prefill,
  action,
  starAction,
}: {
  mode: StudioMode
  data: StudioData
  isAdmin: boolean
  prefill: StudioPrefill
  action: (input: unknown) => Promise<ActionResult<{ batchId: string }>>
  /** star / unstar a prompt template for the signed-in user */
  starAction: (input: unknown) => Promise<ActionResult>
}) {
  const router = useRouter()
  const compose = mode === "compose"
  const templatesById = React.useMemo(
    () => new Map(data.templates.map((t) => [t.id, t])),
    [data.templates]
  )
  const batch = prefill.batch ?? null
  const prefillTemplate = prefill.templateId
    ? (templatesById.get(prefill.templateId) ?? null)
    : null
  const defaultLogo = data.logos.find((l) => l.isDefault)?.id ?? null
  const initialTemplate = prefillTemplate ?? firstTemplate(data.templates, mode)
  const initialCharacter = (): CharacterChoice => {
    if (batch) return batch.character
    return prefill.characterId &&
      data.characters.some((c) => c.id === prefill.characterId)
      ? { kind: "library", id: prefill.characterId }
      : null
  }
  const initialBackground = (): CharacterChoice => {
    if (batch) return batch.background
    return prefill.backgroundId &&
      data.backgrounds.some((g) => g.id === prefill.backgroundId)
      ? { kind: "library", id: prefill.backgroundId }
      : null
  }

  const [feedback, setFeedback] = React.useState<PhotoState>(() =>
    initialPhoto("feedback", data, prefillTemplate, batch)
  )
  const [composeState, setCompose] = React.useState<ComposeState>(() =>
    initialCompose(data, prefillTemplate, batch)
  )
  const [note, setNote] = React.useState(batch?.note ?? "")
  const [scene, setScene] = React.useState(batch?.scene ?? "")
  const [character, setCharacter] =
    React.useState<CharacterChoice>(initialCharacter)
  const [saveCharacter, setSaveCharacter] = React.useState(false)
  const [characterName, setCharacterName] = React.useState("")
  const [background, setBackground] =
    React.useState<CharacterChoice>(initialBackground)
  const [saveBackground, setSaveBackground] = React.useState(false)
  const [backgroundName, setBackgroundName] = React.useState("")
  const [count, setCount] = React.useState(
    prefill.count ?? batch?.count ?? initialTemplate?.defaultCount ?? 4
  )
  const [aspect, setAspect] = React.useState<AspectRatio>(
    batch?.aspect ?? initialTemplate?.defaultAspect ?? "1:1"
  )
  const [providerPref, setProviderPref] = React.useState<ProviderPref>(
    batch?.providerPref ?? initialTemplate?.providerPref ?? "auto"
  )
  const [logoPresetId, setLogoPresetId] = React.useState<string | null>(
    batch ? batch.logoPresetId : defaultLogo
  )
  const [notice, setNotice] = React.useState<Notice | null>(() =>
    batch
      ? { kind: "prefill", missing: batch.missing }
      : prefill.fromBatchId
        ? { kind: "notFound" }
        : null
  )
  /** the photo (feedback: the mode, compose: the product key) was changed while it had a painted mask */
  const [maskDropped, setMaskDropped] = React.useState<string | null>(null)
  const [uploads, setUploads] = React.useState(0)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()
  const [painterOpen, setPainterOpen] = React.useState(false)
  const [advancedOpen, setAdvancedOpen] = React.useState(false)
  /** the add-on picker dialog that is open */
  const [picker, setPicker] = React.useState<
    "template" | "character" | "background" | null
  >(null)
  /** photos uploading inside a picker dialog (it cannot close meanwhile) */
  const [pickerUploads, setPickerUploads] = React.useState(0)
  /** stars toggled on this page (optimistic; the server keeps them) */
  const [stars, setStars] = React.useState<Record<string, boolean>>({})
  const restored = React.useRef(false)

  const products = composeState.products
  const activeProduct =
    products[Math.min(composeState.active, products.length - 1)]!
  const multiProduct = compose && products.length >= 2
  /** the photo on the canvas: the feedback source, or the active compose product */
  const photo: PhotoState = compose
    ? {
        image: activeProduct.image,
        mask: activeProduct.mask,
        maskDraft: activeProduct.maskDraft,
        templateId: composeState.templateId,
      }
    : feedback
  /** feedback: the mode; compose: the active product (what a running mask upload / "photo changed" note belongs to) */
  const photoKey = compose ? activeProduct.key : mode
  /** Update the canvas photo; `productKey` pins a compose product (an async result must not land on another one). */
  function setPhoto(fn: (p: PhotoState) => PhotoState, productKey?: string) {
    if (!compose) return setFeedback(fn)
    setCompose((c) => {
      const i = productKey
        ? c.products.findIndex((x) => x.key === productKey)
        : Math.min(c.active, c.products.length - 1)
      const cur = c.products[i]
      if (!cur) return c
      const next = fn({
        image: cur.image,
        mask: cur.mask,
        maskDraft: cur.maskDraft,
        templateId: c.templateId,
      })
      const list = c.products.slice()
      list[i] = {
        ...cur,
        image: next.image,
        mask: next.mask,
        maskDraft: next.maskDraft,
      }
      return { ...c, products: list, templateId: next.templateId }
    })
  }

  function addProduct() {
    setCompose((c) =>
      c.products.length >= COMPOSE_PRODUCTS_MAX ||
      c.products.some((p) => !p.image)
        ? c
        : {
            ...c,
            products: [...c.products, emptyProduct()],
            active: c.products.length,
          }
    )
  }

  function removeProduct(index: number) {
    setCompose((c) => {
      if (c.products.length <= 1) return c
      const list = c.products.filter((_, i) => i !== index)
      return {
        ...c,
        products: list,
        active: Math.min(Math.max(0, index - 1), list.length - 1),
      }
    })
    toast.success(studio.products.removed(index + 1))
  }

  function setProductLabel(label: string) {
    const key = activeProduct.key
    setCompose((c) => ({
      ...c,
      products: c.products.map((p) => (p.key === key ? { ...p, label } : p)),
    }))
  }
  const isStarred = (tpl: StudioTemplate) => stars[tpl.id] ?? tpl.starred
  // starred first (stable sort keeps the server order inside each group)
  const modeTemplates = React.useMemo(
    () =>
      data.templates
        .filter((t) => t.mode === mode)
        .map((t) => ({ ...t, starred: stars[t.id] ?? t.starred }))
        .sort((a, b) => Number(b.starred) - Number(a.starred)),
    [data.templates, mode, stars]
  )
  const template = photo.templateId
    ? (templatesById.get(photo.templateId) ?? null)
    : null

  // restore the draft once (not when the URL pre-fills the form)
  React.useEffect(() => {
    if (restored.current) return
    restored.current = true
    if (
      prefill.templateId ||
      prefill.count ||
      prefill.characterId ||
      prefill.backgroundId ||
      prefill.fromBatchId
    )
      return
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY)
      if (!raw) return
      const d = JSON.parse(raw) as DraftV1
      if (d.v !== 1) return
      const validTpl = (id: string | null) =>
        id && templatesById.has(id) ? id : null
      // sessionStorage only exists in the browser: the draft is applied once, right after hydration
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFeedback(
        restoreMask({
          ...d.feedback,
          templateId: validTpl(d.feedback.templateId) ?? feedback.templateId,
        })
      )
      const stored: StoredProduct[] = d.products?.length
        ? d.products
        : [{ image: d.compose.image, mask: d.compose.mask, label: "" }]
      const restoredProducts = stored
        .slice(0, COMPOSE_PRODUCTS_MAX)
        .map(toProduct)
      setCompose({
        products: restoredProducts,
        active: Math.min(d.activeProduct ?? 0, restoredProducts.length - 1),
        templateId: validTpl(d.compose.templateId),
      })
      setNote(d.note ?? "")
      setScene(d.scene ?? "")
      const ch = d.character
      setCharacter(
        ch?.kind === "library" && !data.characters.some((c) => c.id === ch.id)
          ? null
          : ch
      )
      setSaveCharacter(!!d.saveCharacter)
      setCharacterName(d.characterName ?? "")
      const bg = d.background ?? null
      setBackground(
        bg?.kind === "library" && !data.backgrounds.some((g) => g.id === bg.id)
          ? null
          : bg
      )
      setSaveBackground(!!d.saveBackground)
      setBackgroundName(d.backgroundName ?? "")
      setCount(d.count)
      setAspect(d.aspect)
      setProviderPref(d.providerPref)
      setLogoPresetId(
        d.logoPresetId && data.logos.some((l) => l.id === d.logoPresetId)
          ? d.logoPresetId
          : null
      )
      if (d.feedback.image || stored.some((p) => p.image) || d.note || d.scene)
        setNotice({ kind: "restored" })
    } catch {
      /* corrupted draft: ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, [])

  // keep the draft
  React.useEffect(() => {
    if (!restored.current) return
    const strip = ({ maskDraft: _m, ...rest }: PhotoState) => rest
    const first = composeState.products[0]!
    const d: DraftV1 = {
      v: 1,
      feedback: strip(feedback),
      compose: {
        image: first.image,
        mask: first.mask,
        templateId: composeState.templateId,
      },
      products: composeState.products.map(
        ({ key: _k, maskDraft: _m, ...rest }) => rest
      ),
      activeProduct: composeState.active,
      note,
      scene,
      character,
      saveCharacter,
      characterName,
      background,
      saveBackground,
      backgroundName,
      count,
      aspect,
      providerPref,
      logoPresetId,
    }
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    } catch {
      /* storage full / disabled */
    }
  }, [
    feedback,
    composeState,
    note,
    scene,
    character,
    saveCharacter,
    characterName,
    background,
    saveBackground,
    backgroundName,
    count,
    aspect,
    providerPref,
    logoPresetId,
  ])

  // warn before leaving while a photo is uploading
  React.useEffect(() => {
    if (uploads === 0) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = studio.upload.leaveWarning
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [uploads])

  const onUploadingChange = React.useCallback(
    (u: boolean) => setUploads((n) => Math.max(0, n + (u ? 1 : -1))),
    []
  )
  const onPickerUploading = React.useCallback(
    (u: boolean) => {
      onUploadingChange(u)
      setPickerUploads((n) => Math.max(0, n + (u ? 1 : -1)))
    },
    [onUploadingChange]
  )

  function toggleStar(id: string, starred: boolean) {
    setStars((s) => ({ ...s, [id]: starred }))
    void starAction({ id, starred })
      .catch(() => null)
      .then((res) => {
        if (res?.ok) return
        setStars((s) => ({ ...s, [id]: !starred }))
        toast.error(res?.error ?? studio.templates.starFailed)
      })
  }

  function pickTemplate(id: string | null) {
    setPhoto((p) => ({ ...p, templateId: id }))
    const tpl = id ? templatesById.get(id) : null
    if (tpl) {
      setCount(tpl.defaultCount)
      setAspect(tpl.defaultAspect)
      setProviderPref(tpl.providerPref)
    }
    setErrors((e) => ({ ...e, templateId: "" }))
  }

  /** "Bắt đầu lại": forget the restored draft and go back to an empty form */
  function resetForm() {
    try {
      sessionStorage.removeItem(DRAFT_KEY)
    } catch {
      /* ignore */
    }
    setFeedback(initialPhoto("feedback", data, null, null))
    setCompose(initialCompose(data, null, null))
    setNote("")
    setScene("")
    setCharacter(null)
    setSaveCharacter(false)
    setCharacterName("")
    setBackground(null)
    setSaveBackground(false)
    setBackgroundName("")
    const tpl = firstTemplate(data.templates, mode)
    setCount(tpl?.defaultCount ?? 4)
    setAspect(tpl?.defaultAspect ?? "1:1")
    setProviderPref(tpl?.providerPref ?? "auto")
    setLogoPresetId(defaultLogo)
    setErrors({})
    setFormError(null)
    setMaskDropped(null)
    setNotice(null)
  }

  function setImage(image: UploadedImage | null) {
    // "Bỏ ảnh" on one of several products takes that product out
    if (compose && !image && products.length > 1) {
      removeProduct(composeState.active)
      return
    }
    // a new photo cannot reuse the old painted area: say so instead of dropping it silently
    const hadMask = !!photo.mask
    setMaskDropped(hadMask && image ? photoKey : null)
    setPhoto((p) => ({ ...p, image, mask: null, maskDraft: null }))
    if (image)
      setErrors((e) => ({
        ...e,
        sourceAssetId: "",
        productAssetId: "",
        products: "",
      }))
    // compose: open the painter right after the product photo is uploaded (ugc-compose.md step 1)
    if (image && compose) setPainterOpen(true)
  }

  async function onMaskDone(result: {
    draft: MaskDraft
    blob: Blob | null
    empty: boolean
  }) {
    const image = photo.image
    const key = photoKey
    if (!image) return
    if (result.empty || !result.blob) {
      setPhoto((p) => ({ ...p, mask: null, maskDraft: result.draft }), key)
      setPainterOpen(false)
      toast.warning(studio.mask.empty)
      return
    }
    onUploadingChange(true)
    try {
      const up = await uploadImage(result.blob, "mask", {
        forAssetId: image.assetId,
        fileName: "mask.png",
      })
      setPhoto(
        (p) => ({
          ...p,
          mask: { assetId: up.assetId, url: up.url },
          maskDraft: result.draft,
        }),
        key
      )
      setMaskDropped(null)
      setErrors((e) => ({ ...e, products: "" }))
      setPainterOpen(false)
    } catch (e) {
      toast.error(
        e instanceof UploadClientError ? e.message : studio.upload.failed
      )
    } finally {
      onUploadingChange(false)
    }
  }

  const characterChoice = character

  function payload() {
    return {
      mode,
      templateId: photo.templateId,
      note: compose ? "" : note,
      scene: compose ? scene : "",
      count,
      aspect,
      providerPref,
      logoPresetId,
      sourceAssetId: compose ? null : (photo.image?.assetId ?? null),
      products: compose
        ? products
            .filter((p) => p.image)
            .map((p) => ({
              assetId: p.image!.assetId,
              maskAssetId: p.mask?.assetId ?? null,
              label: p.label,
            }))
        : [],
      productAssetId: null,
      maskAssetId: compose ? null : (photo.mask?.assetId ?? null),
      characterId:
        compose && characterChoice?.kind === "library"
          ? characterChoice.id
          : null,
      characterAssetId:
        compose && characterChoice?.kind === "upload"
          ? (characterChoice.image?.assetId ?? null)
          : null,
      saveCharacter:
        compose && characterChoice?.kind === "upload" ? saveCharacter : false,
      characterName: compose && saveCharacter ? characterName : "",
      backgroundId: background?.kind === "library" ? background.id : null,
      backgroundAssetId:
        background?.kind === "upload"
          ? (background.image?.assetId ?? null)
          : null,
      saveBackground: background?.kind === "upload" ? saveBackground : false,
      backgroundName:
        background?.kind === "upload" && saveBackground ? backgroundName : "",
    }
  }

  function focusFirstError(fields: Record<string, string>) {
    const order = compose
      ? [
          "products",
          "characterId",
          "characterAssetId",
          "scene",
          "backgroundId",
          "backgroundAssetId",
          "templateId",
          "count",
        ]
      : [
          "sourceAssetId",
          "backgroundId",
          "backgroundAssetId",
          "templateId",
          "note",
          "count",
        ]
    const first = order.find((k) => fields[k])
    // a one-off upload's error shows on its slot
    const alias: Record<string, string> = {
      characterAssetId: "characterId",
      backgroundAssetId: "backgroundId",
    }
    const target = first
      ? document.getElementById(`field-${alias[first] ?? first}`)
      : null
    target?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    const parsed = createBatchSchema.safeParse(payload())
    if (!parsed.success) {
      const fields: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const k = String(issue.path[0] ?? "_")
        fields[k] ??= issue.message
      }
      setErrors(fields)
      focusFirstError(fields)
      return
    }
    setErrors({})
    startTransition(async () => {
      const res = await action(parsed.data).catch(() => null)
      if (!res) {
        setFormError(tCommon.networkError)
        toast.error(tCommon.networkError)
        return
      }
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {})
        setFormError(res.error)
        toast.error(res.error)
        if (res.fieldErrors) focusFirstError(res.fieldErrors)
        return
      }
      try {
        sessionStorage.removeItem(DRAFT_KEY)
      } catch {
        /* ignore */
      }
      toast.success(res.message ?? studio.submitted(count))
      router.push(`/library/${res.data.batchId}`)
    })
  }

  // availability
  const configuredTotal =
    data.accounts.configured.chatgpt + data.accounts.configured.gemini
  const estimate = estimateMinutes(count, providerPref, data.accounts.usable)
  const providerMissing =
    providerPref !== "auto" &&
    providerPref !== "random" &&
    data.accounts.configured[providerPref] === 0 &&
    configuredTotal > 0

  const summaryLine = studio.summary.line(
    count,
    aspect,
    studio.providers[providerPref] ?? providerPref
  )
  const selectedCharacter =
    characterChoice?.kind === "library"
      ? data.characters.find((c) => c.id === characterChoice.id)
      : null
  const characterPreview =
    characterChoice?.kind === "upload" && characterChoice.image
      ? { url: characterChoice.image.url, name: studio.characters.oneOff }
      : selectedCharacter
        ? {
            url: `/api/media/${selectedCharacter.assetId}`,
            name: selectedCharacter.name,
          }
        : null
  const selectedBackground =
    background?.kind === "library"
      ? data.backgrounds.find((g) => g.id === background.id)
      : null
  const backgroundPreview =
    background?.kind === "upload" && background.image
      ? { url: background.image.url, name: studio.backgrounds.oneOff }
      : selectedBackground
        ? {
            url: `/api/media/${selectedBackground.assetId}`,
            name: selectedBackground.name,
          }
        : null
  const logo = data.logos.find((l) => l.id === logoPresetId) ?? null
  const blocked = uploads > 0 || pending
  const photoLabel = compose ? studio.sections.product : studio.sections.source

  const maskButton = photo.image && (
    <Button
      type="button"
      variant={photo.mask ? "outline" : "secondary"}
      className="pointer-coarse:h-10"
      onClick={() => setPainterOpen(true)}
    >
      <HugeiconsIcon
        icon={PaintBrush04Icon}
        strokeWidth={2}
        data-icon="inline-start"
        aria-hidden
      />
      {photo.mask ? studio.mask.edit : studio.mask.open}
    </Button>
  )

  const templateMeta = template
    ? [
        ...template.tags.slice(0, 3),
        studio.templates.variations(template.variationCount),
      ].join(" · ")
    : compose
      ? studio.slots.optional
      : undefined
  const templateSlot = (
    <AssetSlot
      key="template"
      id="field-templateId"
      label={studio.sections.template}
      value={template?.name ?? null}
      placeholder={compose ? studio.slots.templateNone : undefined}
      meta={templateMeta}
      error={errors.templateId}
      thumb={
        template?.previewAssetId
          ? {
              url: `/api/media/${template.previewAssetId}`,
              alt: studio.templates.previewAlt(template.name),
            }
          : null
      }
      icon={NoteEditIcon}
      required={!compose}
      starred={template ? isStarred(template) : false}
      onOpen={() => setPicker("template")}
      onClear={compose ? () => pickTemplate(null) : undefined}
    />
  )
  const characterSlot = compose ? (
    <AssetSlot
      key="character"
      id="field-characterId"
      label={studio.sections.character}
      value={characterPreview?.name ?? null}
      meta={
        selectedCharacter
          ? [
              studio.characters.poses(selectedCharacter.imageCount),
              ...selectedCharacter.tags.slice(0, 2),
            ].join(" · ")
          : undefined
      }
      error={errors.characterId || errors.characterAssetId}
      thumb={
        characterPreview
          ? {
              url: characterPreview.url,
              alt: studio.characters.alt(characterPreview.name),
            }
          : null
      }
      icon={UserGroupIcon}
      required
      onOpen={() => setPicker("character")}
    />
  ) : null
  const backgroundSlot = (
    <AssetSlot
      key="background"
      id="field-backgroundId"
      label={studio.sections.background}
      value={backgroundPreview?.name ?? null}
      placeholder={studio.backgrounds.none}
      meta={
        selectedBackground
          ? [
              studio.backgrounds.poses(selectedBackground.imageCount),
              ...selectedBackground.tags.slice(0, 2),
            ].join(" · ")
          : backgroundPreview
            ? undefined
            : studio.slots.backgroundNone
      }
      error={errors.backgroundId || errors.backgroundAssetId}
      thumb={
        backgroundPreview
          ? {
              url: backgroundPreview.url,
              alt: studio.backgrounds.alt(backgroundPreview.name),
            }
          : null
      }
      icon={Image01Icon}
      onOpen={() => setPicker("background")}
      onClear={() => setBackground(null)}
    />
  )
  // same order in both modes: Prompt mẫu, (Nhân vật), Ảnh nền
  const slots = [templateSlot, characterSlot, backgroundSlot]

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 xl:min-h-0 xl:flex-1"
    >
      {notice && (
        <Alert role="status" className="rounded-2xl">
          <HugeiconsIcon
            icon={
              notice.kind === "prefill" && notice.missing.length === 0
                ? CheckmarkCircle02Icon
                : notice.kind === "restored"
                  ? InformationCircleIcon
                  : Alert02Icon
            }
            strokeWidth={2}
            aria-hidden
            className={cn(
              notice.kind === "prefill" && notice.missing.length === 0
                ? "text-success"
                : notice.kind === "restored"
                  ? "text-info"
                  : "text-warning"
            )}
          />
          <AlertTitle className="text-sm">
            {notice.kind === "restored"
              ? studio.draftRestored
              : notice.kind === "notFound"
                ? studio.prefill.notFound
                : studio.prefill.loaded}
          </AlertTitle>
          {notice.kind === "prefill" && notice.missing.length > 0 && (
            <AlertDescription className="text-pretty">
              <ul className="flex flex-col gap-1">
                {notice.missing.map((m) => (
                  <li key={m}>{MISSING_TEXT[m]}</li>
                ))}
              </ul>
            </AlertDescription>
          )}
          {notice.kind === "restored" && (
            <AlertDescription>
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 pointer-coarse:min-h-10"
                onClick={resetForm}
              >
                {studio.draftReset}
              </Button>
            </AlertDescription>
          )}
          <AlertAction className="top-1.5 right-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10"
              aria-label={studio.dismiss}
              onClick={() => setNotice(null)}
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden />
            </Button>
          </AlertAction>
        </Alert>
      )}
      {formError && (
        <Alert variant="destructive" role="alert" id="studio-form-error">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      {configuredTotal === 0 ? (
        <Alert>
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertTitle>{studio.accounts.noneTitle}</AlertTitle>
          <AlertDescription>
            {isAdmin ? studio.accounts.noneAdmin : studio.accounts.noneStaff}
            {isAdmin && (
              <Button asChild variant="link" className="mt-1 h-auto p-0">
                <Link href="/settings/ai-accounts">
                  {studio.accounts.noneAdminAction}
                </Link>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* columns (same in both modes): 1 photo | 2 Thành phần + Mô tả | 3 Xuất ảnh. Phones: one column in that
          order; lg: photo over column 2 on the left, Xuất ảnh on the right; xl: three columns that fill the rest of
          the screen height (equal-height cards, the photo stage and the text box grow), widths in proportion so a
          wide screen stays balanced. */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-5 xl:min-h-[36rem] xl:flex-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(17rem,1fr)_19rem] xl:items-stretch 2xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)_minmax(20rem,0.8fr)]">
        {/* 1. canvas: the one photo, centred in a fixed-height stage, its tools in a toolbar under it */}
        <Card
          id="field-photo"
          role="group"
          aria-labelledby="field-photo-title"
          className="min-w-0 scroll-mt-24 gap-0 overflow-hidden p-0 lg:col-start-1 lg:row-start-1 xl:min-h-0"
        >
          <PanelHeader
            titleId="field-photo-title"
            title={photoLabel}
            hint={
              compose
                ? multiProduct
                  ? studio.products.multiHint
                  : studio.sections.productHint
                : studio.sections.sourceHint
            }
            aside={
              photo.mask && (
                <Badge className="bg-success/10 text-success-strong">
                  <HugeiconsIcon
                    icon={CheckmarkCircle02Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {studio.mask.painted}
                </Badge>
              )
            }
          />
          {compose && (
            <ProductStrip
              products={products.map((p) => ({
                key: p.key,
                thumbUrl: p.image?.url ?? null,
                painted: !!p.mask,
                label: p.label,
              }))}
              active={composeState.active}
              max={COMPOSE_PRODUCTS_MAX}
              maskRequired={multiProduct}
              disabled={uploads > 0}
              onSelect={(i) => setCompose((c) => ({ ...c, active: i }))}
              onAdd={addProduct}
            />
          )}
          <div
            id={compose ? "field-products" : "field-sourceAssetId"}
            className="xl:flex xl:min-h-0 xl:flex-1 xl:flex-col"
          >
            <ImageUploadField
              // switching modes (or products) unmounts the field: an upload still running for the other one is cancelled
              key={compose ? activeProduct.key : mode}
              id={`studio-${mode}-photo`}
              variant="canvas"
              className="xl:min-h-0 xl:flex-1"
              stageClassName="h-[min(80vw,22rem)] sm:h-[24rem] lg:h-[min(50dvh,28rem)] xl:h-auto xl:min-h-[20rem] xl:flex-1"
              kind={compose ? "product" : "source"}
              label={
                multiProduct
                  ? `${photoLabel} ${composeState.active + 1}`
                  : photoLabel
              }
              value={photo.image}
              onChange={setImage}
              maxEdge={data.maxUploadEdge}
              onUploadingChange={onUploadingChange}
              invalid={
                !!(
                  errors.sourceAssetId ||
                  errors.productAssetId ||
                  (errors.products && (!photo.image || !photo.mask))
                )
              }
              actions={maskButton}
            />
            {photo.image && !photo.mask && maskDropped === photoKey && (
              <p
                role="status"
                className="flex items-start gap-1.5 px-4 pb-3 text-[13px] text-warning-strong lg:px-5"
              >
                <HugeiconsIcon
                  icon={Alert02Icon}
                  strokeWidth={2}
                  aria-hidden
                  className="mt-0.5 size-3.5 shrink-0"
                />
                {studio.mask.droppedOnPhotoChange}
              </p>
            )}
            {photo.image &&
              !photo.mask &&
              maskDropped !== photoKey &&
              // the submit error below already says it: no second, softer copy
              (multiProduct ? (
                errors.products ? null : (
                  <p
                    role="status"
                    className="flex items-start gap-1.5 px-4 pb-3 text-[13px] text-warning-strong lg:px-5"
                  >
                    <HugeiconsIcon
                      icon={Alert02Icon}
                      strokeWidth={2}
                      aria-hidden
                      className="mt-0.5 size-3.5 shrink-0"
                    />
                    {studio.products.maskRequired}
                  </p>
                )
              ) : (
                <p className="px-4 pb-3 text-[13px] text-muted-foreground lg:px-5">
                  {studio.mask.hint}
                </p>
              ))}
            {compose && photo.image && (
              <Field className="px-4 pb-4 lg:px-5">
                <FieldLabel htmlFor="studio-product-label">
                  {studio.products.label}
                </FieldLabel>
                <Input
                  // one input per product: switching products shows that product's name
                  key={activeProduct.key}
                  id="studio-product-label"
                  className="h-10 text-base md:text-sm"
                  value={activeProduct.label}
                  maxLength={PRODUCT_LABEL_MAX}
                  placeholder={studio.products.labelPlaceholder}
                  onChange={(e) => setProductLabel(e.target.value)}
                />
                <FieldDescription className="text-[13px]">
                  {studio.products.labelHint}
                </FieldDescription>
              </Field>
            )}
            {(errors.sourceAssetId ||
              errors.productAssetId ||
              errors.products ||
              errors.maskAssetId) && (
              <FieldError className="px-4 pb-3 lg:px-5">
                {errors.sourceAssetId ||
                  errors.productAssetId ||
                  errors.products ||
                  errors.maskAssetId}
              </FieldError>
            )}
          </div>
        </Card>

        {/* 2. add-ons (one compact slot each, the picker opens in a dialog) + describe */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2 xl:col-start-2 xl:row-start-1 xl:min-h-0">
          <Panel
            id="studio-slots"
            title={studio.slots.title}
            hint={studio.slots.hint}
            bodyClassName="flex-none gap-2"
          >
            {slots}
          </Panel>

          {/* describe: scene (compose, required) or note (feedback) */}
          {compose ? (
            <FormSection
              id="field-scene"
              className="xl:flex-1"
              title={studio.sections.scene}
              hint={studio.sections.sceneHint}
            >
              <Field
                data-invalid={errors.scene ? true : undefined}
                className="xl:flex-1"
              >
                <FieldLabel htmlFor="studio-scene" className="sr-only">
                  {studio.sections.scene}
                </FieldLabel>
                <Textarea
                  id="studio-scene"
                  className="xl:min-h-24 xl:flex-1 xl:resize-none"
                  value={scene}
                  maxLength={GENERATION_TEXT_MAX}
                  rows={3}
                  aria-invalid={errors.scene ? true : undefined}
                  placeholder={studio.sceneChips[0]}
                  onChange={(e) => {
                    setScene(e.target.value)
                    if (errors.scene) setErrors((x) => ({ ...x, scene: "" }))
                  }}
                />
                <div className="flex flex-wrap gap-1.5">
                  {studio.sceneChips.map((chip) => (
                    <Button
                      key={chip}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 px-2.5 text-[13px] sm:h-8"
                      onClick={() => {
                        setScene((s) =>
                          s.trim() ? `${s.trim()}, ${chip}` : chip
                        )
                        setErrors((x) => ({ ...x, scene: "" }))
                      }}
                    >
                      {chip}
                    </Button>
                  ))}
                </div>
                <FieldError>{errors.scene}</FieldError>
              </Field>
            </FormSection>
          ) : (
            <FormSection
              id="field-note"
              className="xl:flex-1"
              title={studio.sections.note}
              hint={studio.sections.noteHint}
            >
              <Field
                data-invalid={errors.note ? true : undefined}
                className="xl:flex-1"
              >
                <FieldLabel htmlFor="studio-note" className="sr-only">
                  {studio.sections.note}
                </FieldLabel>
                <Textarea
                  id="studio-note"
                  className="xl:min-h-24 xl:flex-1 xl:resize-none"
                  value={note}
                  rows={3}
                  maxLength={GENERATION_TEXT_MAX}
                  placeholder={studio.noteChips[0]}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {studio.noteChips.map((chip) => (
                    <Button
                      key={chip}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 px-2.5 text-[13px] sm:h-8"
                      onClick={() =>
                        setNote((s) =>
                          s.trim() ? `${s.trim()}, ${chip}` : chip
                        )
                      }
                    >
                      {chip}
                    </Button>
                  ))}
                </div>
                <FieldError>{errors.note}</FieldError>
              </Field>
            </FormSection>
          )}
        </div>

        {/* 3. settings panel: (phones) a card in the flow + sticky bottom bar; (lg) a sticky inspector whose body
          scrolls and whose footer is the same bar. `contents` lets the bar stick to the column grid on phones. */}
        <aside
          aria-label={studio.sections.output}
          className="max-lg:contents lg:sticky lg:top-[calc(var(--app-topbar-offset,0px)+1rem)] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex lg:max-h-[calc(100dvh-var(--app-topbar-offset,0px)-2rem)] lg:flex-col xl:static xl:col-start-3 xl:row-span-1 xl:max-h-none xl:min-h-0"
        >
          <Card className="gap-0 p-0 lg:min-h-0 lg:overflow-y-auto lg:rounded-b-none xl:flex-1">
            <PanelHeader
              titleId="studio-output-title"
              title={studio.sections.output}
              hint={studio.sections.outputHint}
            />
            <section
              id="field-count"
              aria-labelledby="studio-output-title"
              className="flex scroll-mt-24 flex-col gap-4 p-4 lg:p-5"
            >
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">{studio.sections.count}</p>
                <CountPicker
                  id="studio-count"
                  value={count}
                  onChange={setCount}
                />
                <FieldError>{errors.count}</FieldError>
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium" id="studio-aspect-label">
                  {studio.sections.aspect}
                </p>
                <SegmentedControl<AspectRatio>
                  ariaLabel={studio.sections.aspect}
                  value={aspect}
                  onValueChange={setAspect}
                  fill="always"
                  className="sm:max-w-md lg:max-w-none"
                  options={ASPECT_RATIOS.map((a) => ({
                    value: a,
                    label: a,
                    ariaLabel: studio.aspects[a],
                  }))}
                />
              </div>
            </section>

            <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex min-h-14 w-full items-center justify-between gap-3 border-t px-4 py-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:px-5"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      {studio.sections.advanced}
                    </span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {studio.sections.advancedSummary(
                        studio.providers[providerPref] ?? providerPref,
                        logo ? logo.name : studio.logo.none
                      )}
                    </span>
                  </span>
                  <HugeiconsIcon
                    icon={ArrowDown01Icon}
                    strokeWidth={2}
                    aria-hidden
                    className={cn(
                      "size-5 shrink-0 transition-transform",
                      advancedOpen && "rotate-180"
                    )}
                  />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="flex flex-col gap-5 px-4 pt-1 pb-5 lg:px-5">
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">
                    {studio.sections.provider}
                  </p>
                  <SegmentedControl<ProviderPref>
                    ariaLabel={studio.sections.provider}
                    value={providerPref}
                    onValueChange={setProviderPref}
                    fill="always"
                    // 4 options do not fit the narrow settings column of the desktop layout: 2 x 2 there
                    className="sm:max-w-md lg:grid lg:max-w-none lg:grid-cols-2"
                    options={PROVIDER_PREFS.map((p) => ({
                      value: p,
                      label: studio.providers[p] ?? p,
                    }))}
                  />
                  <p className="text-[13px] text-muted-foreground">
                    {providerMissing
                      ? studio.accounts.noneProvider(
                          studio.providers[providerPref] ?? providerPref
                        )
                      : providerPref === "random"
                        ? studio.providers.randomHint
                        : studio.providers.autoHint}
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="studio-logo" className="text-sm font-medium">
                    {studio.sections.logo}
                  </label>
                  <LogoPicker
                    id="studio-logo"
                    logos={data.logos}
                    value={logoPresetId}
                    onChange={setLogoPresetId}
                    isAdmin={isAdmin}
                  />
                  <p className="text-[13px] text-muted-foreground">
                    {studio.sections.logoHint}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium">
                    {studio.sections.metadata}
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    {studio.sections.metadataHint}
                  </p>
                </div>
              </CollapsibleContent>
            </Collapsible>

            <p className="border-t px-4 py-3 text-xs leading-5 text-muted-foreground lg:px-5">
              {data.synthidRemoval
                ? studio.summary.honestySynthid
                : studio.summary.honesty}
            </p>
          </Card>

          <InspectorBar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold tabular-nums">
                {summaryLine}
              </p>
              <p
                className="truncate text-xs text-muted-foreground lg:whitespace-normal"
                aria-live="polite"
              >
                {uploads > 0
                  ? studio.upload.preparing
                  : estimate
                    ? `${studio.summary.estimate(estimate.min, estimate.max)} ${studio.summary.estimateAccounts(estimate.accounts)}`
                    : studio.accounts.noneTitle}
              </p>
            </div>
            <Button
              type="submit"
              variant="brand"
              className="h-11 shrink-0 px-5"
              disabled={blocked}
            >
              {pending && <Spinner aria-hidden />}
              {pending ? studio.submitting : studio.submit(count)}
            </Button>
          </InspectorBar>
        </aside>
      </div>

      {/* pickers */}
      <PickerDialog
        open={picker === "template"}
        onOpenChange={(o) => !o && setPicker(null)}
        title={studio.sections.template}
        description={studio.templates.dialogDescription}
        status={
          template?.name ??
          (compose ? studio.slots.templateNone : studio.slots.notChosen)
        }
      >
        {modeTemplates.length === 0 ? (
          <EmptyState
            bordered
            icon={TextIcon}
            title={studio.templates.emptyTitle}
            description={
              isAdmin
                ? studio.templates.emptyDescription
                : studio.templates.emptyStaff
            }
            className="rounded-2xl p-5 md:p-6"
            action={
              isAdmin ? (
                <Button
                  asChild
                  variant="outline"
                  className="pointer-coarse:h-10"
                >
                  <Link href={PROMPTS_HREF}>
                    {studio.templates.emptyAdminAction}
                  </Link>
                </Button>
              ) : null
            }
          />
        ) : (
          <TemplatePicker
            templates={modeTemplates}
            value={photo.templateId}
            onChange={(id) => {
              pickTemplate(id)
              setPicker(null)
            }}
            onToggleStar={toggleStar}
            allowNone={compose}
            invalid={!!errors.templateId}
          />
        )}
      </PickerDialog>

      {compose && (
        <PickerDialog
          open={picker === "character"}
          onOpenChange={(o) => !o && setPicker(null)}
          title={studio.sections.character}
          description={studio.slots.characterDescription}
          status={characterPreview?.name ?? studio.slots.notChosen}
          busy={pickerUploads > 0}
        >
          <CharacterPicker
            characters={data.characters}
            value={character}
            onChange={(v) => {
              setCharacter(v)
              setErrors((e) => ({
                ...e,
                characterId: "",
                characterAssetId: "",
              }))
              if (v?.kind === "library") setPicker(null)
            }}
            saveToLibrary={saveCharacter}
            onSaveToLibraryChange={setSaveCharacter}
            name={characterName}
            onNameChange={setCharacterName}
            maxEdge={data.maxUploadEdge}
            onUploadingChange={onPickerUploading}
            invalid={!!(errors.characterId || errors.characterAssetId)}
          />
        </PickerDialog>
      )}

      <PickerDialog
        open={picker === "background"}
        onOpenChange={(o) => !o && setPicker(null)}
        title={studio.sections.background}
        description={studio.slots.backgroundDescription}
        status={backgroundPreview?.name ?? studio.backgrounds.none}
        busy={pickerUploads > 0}
      >
        <CharacterPicker
          kind="background"
          characters={data.backgrounds}
          value={background}
          onChange={(v) => {
            setBackground(v)
            setErrors((e) => ({
              ...e,
              backgroundId: "",
              backgroundAssetId: "",
            }))
            if (v === null || v.kind === "library") setPicker(null)
          }}
          saveToLibrary={saveBackground}
          onSaveToLibraryChange={setSaveBackground}
          name={backgroundName}
          onNameChange={setBackgroundName}
          maxEdge={data.maxUploadEdge}
          onUploadingChange={onPickerUploading}
          invalid={!!(errors.backgroundId || errors.backgroundAssetId)}
        />
      </PickerDialog>

      {photo.image && (
        <MaskPainter
          // one painter per photo: switching products never shows another product's strokes
          key={photoKey}
          open={painterOpen}
          onOpenChange={setPainterOpen}
          imageUrl={photo.image.url}
          imageWidth={photo.image.width}
          imageHeight={photo.image.height}
          value={photo.maskDraft}
          onDone={onMaskDone}
        />
      )}
    </form>
  )
}
