"use client"

// The /studio form (product.md §4.1-4.3, ugc-compose.md). Mobile first: one column of blocks + a sticky bottom bar
// ("8 ảnh · 4:5 · Tự động" + the page's single brand button "Tạo 8 ảnh"); from lg: form left, sticky summary /
// preview right (the same bar becomes the bottom of that card).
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
  InformationCircleIcon,
  PaintBrush04Icon,
  TextIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { EmptyState, SegmentedControl, Stepper } from "@/components/app"
import { ZoomableImage } from "@/components/media"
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { ActionResult } from "@/lib/action-result"
import { common as tCommon } from "@/lib/i18n/vi/common"
import { studio } from "@/lib/i18n/vi/studio"
import {
  ASPECT_RATIOS,
  createBatchSchema,
  GENERATION_TEXT_MAX,
  PROVIDER_PREFS,
} from "@/lib/schemas/generation"
import type { AspectRatio, ProviderPref } from "@/server/db/enums"
import type {
  PrefillMissing,
  StudioBatchPrefill,
  StudioData,
  StudioTemplate,
} from "@/server/generation/studio-data"

import { CharacterPicker, type CharacterChoice } from "./character-picker"
import { CountPicker } from "./count-picker"
import { estimateMinutes } from "./estimate"
import { FormSection } from "./form-section"
import { LogoPicker } from "./logo-picker"
import { TemplatePicker } from "./template-picker"

export type StudioMode = "feedback" | "compose"

export interface StudioPrefill {
  templateId: string | null
  count: number | null
  characterId: string | null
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

interface DraftV1 {
  v: 1
  feedback: Omit<PhotoState, "maskDraft">
  compose: Omit<PhotoState, "maskDraft">
  note: string
  scene: string
  character: CharacterChoice
  saveCharacter: boolean
  characterName: string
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
  template: studio.prefill.templateMissing,
  logo: studio.prefill.logoMissing,
}

export function StudioForm({
  mode,
  data,
  isAdmin,
  prefill,
  action,
}: {
  mode: StudioMode
  data: StudioData
  isAdmin: boolean
  prefill: StudioPrefill
  action: (input: unknown) => Promise<ActionResult<{ batchId: string }>>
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

  const [feedback, setFeedback] = React.useState<PhotoState>(() =>
    initialPhoto("feedback", data, prefillTemplate, batch)
  )
  const [composeState, setCompose] = React.useState<PhotoState>(() =>
    initialPhoto("compose", data, prefillTemplate, batch)
  )
  const [note, setNote] = React.useState(batch?.note ?? "")
  const [scene, setScene] = React.useState(batch?.scene ?? "")
  const [character, setCharacter] =
    React.useState<CharacterChoice>(initialCharacter)
  const [saveCharacter, setSaveCharacter] = React.useState(false)
  const [characterName, setCharacterName] = React.useState("")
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
  /** the photo of this mode was changed while it had a painted mask (the mask was dropped) */
  const [maskDropped, setMaskDropped] = React.useState<StudioMode | null>(null)
  const [uploads, setUploads] = React.useState(0)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()
  const [painterOpen, setPainterOpen] = React.useState(false)
  const [advancedOpen, setAdvancedOpen] = React.useState(false)
  const restored = React.useRef(false)

  const photo = compose ? composeState : feedback
  const setPhoto = compose ? setCompose : setFeedback
  const modeTemplates = React.useMemo(
    () => data.templates.filter((t) => t.mode === mode),
    [data.templates, mode]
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
      setCompose(
        restoreMask({
          ...d.compose,
          templateId: validTpl(d.compose.templateId),
        })
      )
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
      setCount(d.count)
      setAspect(d.aspect)
      setProviderPref(d.providerPref)
      setLogoPresetId(
        d.logoPresetId && data.logos.some((l) => l.id === d.logoPresetId)
          ? d.logoPresetId
          : null
      )
      if (d.feedback.image || d.compose.image || d.note || d.scene)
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
    const d: DraftV1 = {
      v: 1,
      feedback: strip(feedback),
      compose: strip(composeState),
      note,
      scene,
      character,
      saveCharacter,
      characterName,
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
    setCompose(initialPhoto("compose", data, null, null))
    setNote("")
    setScene("")
    setCharacter(null)
    setSaveCharacter(false)
    setCharacterName("")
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
    // a new photo cannot reuse the old painted area: say so instead of dropping it silently
    const hadMask = !!photo.mask
    setMaskDropped(hadMask && image ? mode : null)
    setPhoto((p) => ({ ...p, image, mask: null, maskDraft: null }))
    if (image)
      setErrors((e) => ({ ...e, sourceAssetId: "", productAssetId: "" }))
    // compose: open the painter right after the product photo is uploaded (ugc-compose.md step 1)
    if (image && compose) setPainterOpen(true)
  }

  async function onMaskDone(result: {
    draft: MaskDraft
    blob: Blob | null
    empty: boolean
  }) {
    const image = photo.image
    if (!image) return
    if (result.empty || !result.blob) {
      setPhoto((p) => ({ ...p, mask: null, maskDraft: result.draft }))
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
      setPhoto((p) => ({
        ...p,
        mask: { assetId: up.assetId, url: up.url },
        maskDraft: result.draft,
      }))
      setMaskDropped(null)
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
  const characterReady =
    characterChoice?.kind === "library" ||
    (characterChoice?.kind === "upload" && !!characterChoice.image)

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
      productAssetId: compose ? (photo.image?.assetId ?? null) : null,
      maskAssetId: photo.mask?.assetId ?? null,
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
    }
  }

  function focusFirstError(fields: Record<string, string>) {
    const order = compose
      ? [
          "productAssetId",
          "characterId",
          "characterAssetId",
          "scene",
          "templateId",
          "count",
        ]
      : ["sourceAssetId", "templateId", "note", "count"]
    const first = order.find((k) => fields[k])
    const target = first ? document.getElementById(`field-${first}`) : null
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
    data.accounts.configured[providerPref] === 0 &&
    configuredTotal > 0

  // compose progress (Stepper 1/2/3, still one page)
  const composeStep = !photo.image ? 0 : !characterReady ? 1 : 2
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
  const logo = data.logos.find((l) => l.id === logoPresetId) ?? null
  const blocked = uploads > 0 || pending
  const photoLabel = compose ? studio.sections.product : studio.sections.source

  const maskButton = photo.image && (
    <Button
      type="button"
      variant={photo.mask ? "outline" : compose ? "secondary" : "outline"}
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

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6"
    >
      <div className="flex min-w-0 flex-col gap-4">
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
                <HugeiconsIcon
                  icon={Cancel01Icon}
                  strokeWidth={2}
                  aria-hidden
                />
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

        {compose && (
          <Card className="px-4 py-3 lg:px-5">
            <Stepper
              current={composeStep}
              steps={[
                { title: studio.steps.product },
                { title: studio.steps.character },
                { title: studio.steps.scene },
              ]}
            />
          </Card>
        )}

        {/* 1. photo */}
        <FormSection
          id="field-photo"
          step={compose ? 1 : undefined}
          title={photoLabel}
          hint={
            compose ? studio.sections.productHint : studio.sections.sourceHint
          }
        >
          <div id={compose ? "field-productAssetId" : "field-sourceAssetId"}>
            <ImageUploadField
              // switching modes unmounts the field: an upload still running for the other mode is cancelled
              key={mode}
              id={`studio-${mode}-photo`}
              kind={compose ? "product" : "source"}
              label={photoLabel}
              value={photo.image}
              onChange={setImage}
              maxEdge={data.maxUploadEdge}
              onUploadingChange={onUploadingChange}
              invalid={!!(errors.sourceAssetId || errors.productAssetId)}
              actions={maskButton}
              badge={
                photo.mask ? (
                  <Badge className="bg-background/90 text-success-strong shadow-sm">
                    <HugeiconsIcon
                      icon={CheckmarkCircle02Icon}
                      strokeWidth={2}
                      aria-hidden
                    />
                    {studio.mask.painted}
                  </Badge>
                ) : null
              }
            />
            {photo.image && !photo.mask && maskDropped === mode && (
              <p
                role="status"
                className="mt-2 flex items-start gap-1.5 text-[13px] text-warning-strong"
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
            {photo.image && !photo.mask && maskDropped !== mode && (
              <p className="mt-2 text-[13px] text-muted-foreground">
                {studio.mask.hint}
              </p>
            )}
            <FieldError>
              {errors.sourceAssetId ||
                errors.productAssetId ||
                errors.maskAssetId}
            </FieldError>
          </div>
        </FormSection>

        {/* 2. character (compose) */}
        {compose && (
          <FormSection
            id="field-characterId"
            step={2}
            title={studio.sections.character}
            hint={studio.sections.characterHint}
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
              }}
              saveToLibrary={saveCharacter}
              onSaveToLibraryChange={setSaveCharacter}
              name={characterName}
              onNameChange={setCharacterName}
              maxEdge={data.maxUploadEdge}
              onUploadingChange={onUploadingChange}
              invalid={!!(errors.characterId || errors.characterAssetId)}
            />
            <FieldError>
              {errors.characterId || errors.characterAssetId}
            </FieldError>
          </FormSection>
        )}

        {/* 3. scene (compose) */}
        {compose && (
          <FormSection
            id="field-scene"
            step={3}
            title={studio.sections.scene}
            hint={studio.sections.sceneHint}
          >
            <Field data-invalid={errors.scene ? true : undefined}>
              <FieldLabel htmlFor="studio-scene" className="sr-only">
                {studio.sections.scene}
              </FieldLabel>
              <Textarea
                id="studio-scene"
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
                    className="h-10 sm:h-8"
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
        )}

        {/* template */}
        <FormSection
          id="field-templateId"
          title={studio.sections.template}
          hint={
            compose
              ? studio.sections.templateOptional
              : studio.sections.templateHint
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
                    <Link href="/assets?tab=prompts">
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
              onChange={pickTemplate}
              allowNone={compose}
              invalid={!!errors.templateId}
            />
          )}
          <FieldError>{errors.templateId}</FieldError>
        </FormSection>

        {/* note (feedback) */}
        {!compose && (
          <FormSection
            id="field-note"
            title={studio.sections.note}
            hint={studio.sections.noteHint}
          >
            <Field data-invalid={errors.note ? true : undefined}>
              <FieldLabel htmlFor="studio-note" className="sr-only">
                {studio.sections.note}
              </FieldLabel>
              <Textarea
                id="studio-note"
                value={note}
                rows={2}
                maxLength={GENERATION_TEXT_MAX}
                onChange={(e) => setNote(e.target.value)}
              />
              <FieldError>{errors.note}</FieldError>
            </Field>
          </FormSection>
        )}

        {/* count + aspect */}
        <FormSection id="field-count" title={studio.sections.count}>
          <CountPicker id="studio-count" value={count} onChange={setCount} />
          <FieldError>{errors.count}</FieldError>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium" id="studio-aspect-label">
              {studio.sections.aspect}
            </p>
            <SegmentedControl<AspectRatio>
              ariaLabel={studio.sections.aspect}
              value={aspect}
              onValueChange={setAspect}
              fill="always"
              className="sm:max-w-md"
              options={ASPECT_RATIOS.map((a) => ({
                value: a,
                label: a,
                ariaLabel: studio.aspects[a],
              }))}
            />
          </div>
        </FormSection>

        {/* advanced */}
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <Card className="gap-0 p-0">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:px-5"
              >
                <span className="min-w-0">
                  <span className="block text-base font-semibold">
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
            <CollapsibleContent className="flex flex-col gap-5 border-t px-4 pt-4 pb-5 lg:px-5">
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">
                  {studio.sections.provider}
                </p>
                <SegmentedControl<ProviderPref>
                  ariaLabel={studio.sections.provider}
                  value={providerPref}
                  onValueChange={setProviderPref}
                  fill="always"
                  className="sm:max-w-md"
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
          </Card>
        </Collapsible>
      </div>

      {/* summary: desktop card + (phones) sticky bottom bar; `contents` lets the bar stick to the form on phones */}
      <aside
        aria-label={studio.summary.title}
        className="max-lg:contents lg:sticky lg:top-[calc(var(--app-topbar-offset,0px)+1rem)]"
      >
        <Card className="hidden gap-4 p-5 lg:flex lg:rounded-b-none">
          <h2 className="text-base font-semibold">{studio.summary.title}</h2>
          {photo.image ? (
            <div className="flex gap-2">
              <ZoomableImage
                images={[
                  {
                    src: photo.image.url,
                    alt: studio.upload.previewAlt(photoLabel),
                    width: photo.image.width,
                    height: photo.image.height,
                  },
                  ...(photo.mask
                    ? [{ src: photo.mask.url, alt: studio.mask.painted }]
                    : []),
                ]}
                className="relative flex-1 overflow-hidden rounded-xl bg-muted"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
                <img
                  src={photo.image.url}
                  alt={studio.upload.previewAlt(photoLabel)}
                  className="aspect-square w-full object-cover"
                />
              </ZoomableImage>
              {compose && characterPreview && (
                <ZoomableImage
                  images={[
                    {
                      src: characterPreview.url,
                      alt: studio.characters.alt(characterPreview.name),
                    },
                  ]}
                  className="flex-1 overflow-hidden rounded-xl bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
                  <img
                    src={characterPreview.url}
                    alt={studio.characters.alt(characterPreview.name)}
                    className="aspect-square w-full object-cover"
                  />
                </ZoomableImage>
              )}
            </div>
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center rounded-xl border border-dashed bg-muted/30 px-6 text-center text-[13px] text-muted-foreground">
              {studio.summary.previewEmpty}
            </div>
          )}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">
              {studio.sections.template}
            </dt>
            <dd className="truncate text-right font-medium">
              {template?.name ?? studio.templates.none}
            </dd>
            <dt className="text-muted-foreground">{studio.sections.count}</dt>
            <dd className="text-right font-medium tabular-nums">
              {studio.count.value(count)}
            </dd>
            <dt className="text-muted-foreground">{studio.sections.aspect}</dt>
            <dd className="text-right font-medium">{studio.aspects[aspect]}</dd>
            <dt className="text-muted-foreground">
              {studio.sections.provider}
            </dt>
            <dd className="text-right font-medium">
              {studio.providers[providerPref]}
            </dd>
            <dt className="text-muted-foreground">{studio.sections.logo}</dt>
            <dd className="truncate text-right font-medium">
              {logo?.name ?? studio.logo.none}
            </dd>
          </dl>
          <p className="text-[13px] text-muted-foreground">
            {studio.summary.honesty}
          </p>
        </Card>

        <div className="glass-strong sticky bottom-[calc(var(--app-bottom-offset,0px)+0.5rem)] z-30 flex items-center gap-3 rounded-2xl px-3 py-2.5 shadow-lg ring-1 ring-foreground/10 lg:static lg:rounded-t-none lg:border-t lg:bg-card lg:px-5 lg:py-4 lg:shadow-none lg:[backdrop-filter:none]">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold tabular-nums">
              {summaryLine}
            </p>
            <p
              className="truncate text-xs text-muted-foreground"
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
        </div>
      </aside>

      {photo.image && (
        <MaskPainter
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
