"use client"
// Batch page prompt dialog (owner or admin), two uses:
// - "Tạo tiếp": N more images in THIS batch. Same inputs as the batch (photos, character, background, provider,
//   logo); the template, the text (Ghi chú thêm / Mô tả ảnh tạo ra, by mode) and the ratio start from the newest
//   image and may be edited - edited ones apply to the new images only.
// - "Sửa và tạo lại" one failed image: the same fields (no count) starting from that image's own prompt; the image is
//   made again in place (same number).
// The images join the grid and the page polls again. Dialog on desktop, bottom sheet on phones (ui/dialog).
import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Alert02Icon,
  AiMagicIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { SegmentedControl } from "@/components/app"
import { CountPicker } from "@/components/studio/count-picker"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { ActionResult } from "@/lib/action-result"
import { common } from "@/lib/i18n/vi/common"
import { library as t } from "@/lib/i18n/vi/library"
import { studio } from "@/lib/i18n/vi/studio"
import {
  ASPECT_RATIOS,
  BATCH_COUNT_MAX,
  BATCH_TOTAL_MAX,
  GENERATION_TEXT_MAX,
} from "@/lib/schemas/generation"
import type { AspectRatio } from "@/server/db/enums"

import type {
  BatchActions,
  BatchDetail,
  ExtendTemplateOption,
  ItemPrompt,
} from "./types"

const NO_TEMPLATE = "__none__"

/** What the dialog does: more images, or one failed image made again in place. */
export type PromptDialogTarget =
  | { kind: "extend" }
  | { kind: "item"; itemId: string; n: number; prompt: ItemPrompt }

export function ExtendDialog({
  batch,
  total,
  templates,
  target,
  open,
  onOpenChange,
  actions,
}: {
  batch: BatchDetail
  /** images in the batch now (live) */
  total: number
  templates: ExtendTemplateOption[]
  target: PromptDialogTarget
  open: boolean
  onOpenChange: (open: boolean) => void
  actions: Pick<BatchActions, "extend" | "editRetryItem">
}) {
  const [pending, setPending] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {/* the form mounts on each open, so it always starts from the newest prompt / the image's own */}
        <PromptForm
          key={target.kind === "item" ? target.itemId : "extend"}
          batch={batch}
          total={total}
          templates={templates}
          target={target}
          actions={actions}
          onClose={() => onOpenChange(false)}
          onPendingChange={setPending}
        />
      </DialogContent>
    </Dialog>
  )
}

function PromptForm({
  batch,
  total,
  templates,
  target,
  actions,
  onClose,
  onPendingChange,
}: {
  batch: BatchDetail
  total: number
  templates: ExtendTemplateOption[]
  target: PromptDialogTarget
  actions: Pick<BatchActions, "extend" | "editRetryItem">
  onClose: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const router = useRouter()
  const compose = batch.mode === "compose"
  const single = target.kind === "item"
  const start = single ? target.prompt : batch.nextPrompt
  const room = Math.max(0, BATCH_TOTAL_MAX - total)
  const max = Math.min(BATCH_COUNT_MAX, room)
  const blocked = !single && room === 0
  const [count, setCount] = React.useState(() => Math.min(4, Math.max(1, max)))
  const [templateId, setTemplateId] = React.useState<string>(
    start.templateId && templates.some((x) => x.id === start.templateId)
      ? start.templateId
      : compose
        ? NO_TEMPLATE
        : (templates[0]?.id ?? NO_TEMPLATE)
  )
  const [text, setText] = React.useState(compose ? start.scene : start.note)
  const [aspect, setAspect] = React.useState<AspectRatio>(start.aspect)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startPending] = React.useTransition()
  const idp = React.useId()

  const chosenTemplate = templateId === NO_TEMPLATE ? null : templateId
  const batchText = (compose ? batch.sceneText : batch.userNote) ?? ""
  const edited =
    chosenTemplate !== batch.templateId ||
    text.trim() !== batchText.trim() ||
    aspect !== batch.aspect
  const field = compose ? studio.sections.scene : studio.sections.note
  const chips = compose ? studio.sceneChips : studio.noteChips

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending || blocked) return
    const next: Record<string, string> = {}
    if (!compose && !chosenTemplate)
      next.templateId = studio.validation.templateRequired
    if (compose && !text.trim()) next.scene = studio.validation.sceneRequired
    if (Object.keys(next).length) return setErrors(next)
    setErrors({})
    setError(null)
    onPendingChange(true)
    const fields = {
      templateId: chosenTemplate,
      note: compose ? "" : text,
      scene: compose ? text : "",
      aspect,
    }
    startPending(async () => {
      let res: ActionResult<{ added: number } | { itemId: string }>
      try {
        res = single
          ? await actions.editRetryItem({ itemId: target.itemId, ...fields })
          : await actions.extend({ batchId: batch.id, count, ...fields })
      } catch {
        res = { ok: false, error: common.networkError }
      }
      onPendingChange(false)
      if (!res.ok) {
        setError(res.error)
        setErrors(res.fieldErrors ?? {})
        return
      }
      toast.success(
        res.message ??
          (single ? t.editRetry.submitted(target.n) : t.extend.submitted(count))
      )
      onClose()
      router.refresh()
    })
  }

  const textKey = compose ? "scene" : "note"
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>
          {single ? t.editRetry.title(target.n) : t.extend.title}
        </DialogTitle>
        <DialogDescription>
          {single ? t.editRetry.description : t.extend.description}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-5">
        {!single && (
          <Field data-invalid={!!errors.count || undefined}>
            <FieldLabel htmlFor={`${idp}-count`}>{t.extend.count}</FieldLabel>
            {room > 0 ? (
              <CountPicker
                id={`${idp}-count`}
                value={count}
                onChange={setCount}
                max={max}
                layout="inline"
              />
            ) : null}
            <FieldDescription>
              {room > 0
                ? t.extend.countHint(room, BATCH_TOTAL_MAX)
                : t.extend.full(BATCH_TOTAL_MAX)}
            </FieldDescription>
            {errors.count && <FieldError>{errors.count}</FieldError>}
          </Field>
        )}
        <Field data-invalid={!!errors.aspect || undefined}>
          <FieldLabel id={`${idp}-aspect`}>{t.extend.aspect}</FieldLabel>
          <SegmentedControl<AspectRatio>
            ariaLabel={t.extend.aspect}
            value={aspect}
            onValueChange={setAspect}
            fill="always"
            options={ASPECT_RATIOS.map((a) => ({
              value: a,
              label: a,
              ariaLabel:
                a === batch.aspect
                  ? `${studio.aspects[a]} (${t.extend.aspectBatch})`
                  : studio.aspects[a],
            }))}
          />
          <FieldDescription>
            {single ? t.editRetry.aspectHint : t.extend.aspectHint}
          </FieldDescription>
          {errors.aspect && <FieldError>{errors.aspect}</FieldError>}
        </Field>
        <Field data-invalid={!!errors.templateId || undefined}>
          <FieldLabel htmlFor={`${idp}-template`}>
            {t.extend.template}
          </FieldLabel>
          <Select
            value={templateId}
            onValueChange={(v) => {
              setTemplateId(v)
              if (errors.templateId)
                setErrors((x) => ({ ...x, templateId: "" }))
            }}
          >
            <SelectTrigger
              id={`${idp}-template`}
              className="h-10 w-full"
              aria-invalid={!!errors.templateId || undefined}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {compose && (
                <SelectItem value={NO_TEMPLATE}>
                  {t.extend.templateNone}
                </SelectItem>
              )}
              {templates.map((tpl) => (
                <SelectItem key={tpl.id} value={tpl.id}>
                  {tpl.name}
                  <span className="text-muted-foreground">
                    {" · "}
                    {[
                      tpl.id === batch.templateId && t.extend.templateCurrent,
                      !tpl.active && t.extend.templateOff,
                      t.extend.templateVariations(tpl.variationCount),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>{t.extend.templateHint}</FieldDescription>
          {errors.templateId && <FieldError>{errors.templateId}</FieldError>}
        </Field>
        <Field data-invalid={!!errors[textKey] || undefined}>
          <FieldLabel htmlFor={`${idp}-text`}>{field}</FieldLabel>
          <Textarea
            id={`${idp}-text`}
            value={text}
            rows={3}
            maxLength={GENERATION_TEXT_MAX}
            placeholder={chips[0]}
            aria-invalid={!!errors[textKey] || undefined}
            onChange={(e) => {
              setText(e.target.value)
              if (errors[textKey]) setErrors((x) => ({ ...x, [textKey]: "" }))
            }}
          />
          <div className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <Button
                key={chip}
                type="button"
                variant="outline"
                size="sm"
                className="h-10 px-2.5 text-[13px] sm:h-8"
                onClick={() => {
                  setText((s) => (s.trim() ? `${s.trim()}, ${chip}` : chip))
                  setErrors((x) => ({ ...x, [textKey]: "" }))
                }}
              >
                {chip}
              </Button>
            ))}
          </div>
          <FieldDescription>
            {compose ? studio.sections.sceneHint : studio.sections.noteHint}
          </FieldDescription>
          {errors[textKey] && <FieldError>{errors[textKey]}</FieldError>}
        </Field>
        {edited && (
          <div className="flex flex-col gap-2 rounded-xl bg-info/10 p-3 text-[13px] leading-5 text-info-strong sm:flex-row sm:items-center sm:justify-between">
            <p>{single ? t.editRetry.edited : t.extend.edited}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 self-start bg-card sm:self-auto pointer-coarse:h-10"
              onClick={() => {
                setTemplateId(
                  batch.templateId &&
                    templates.some((x) => x.id === batch.templateId)
                    ? batch.templateId
                    : NO_TEMPLATE
                )
                setText(batchText)
                setAspect(batch.aspect)
                setErrors({})
              }}
            >
              {t.extend.reset}
            </Button>
          </div>
        )}
      </FieldGroup>
      {error && (
        <Alert variant="destructive">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter className="[&>button]:h-10 sm:[&>button]:h-9">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={pending}
        >
          {common.cancel}
        </Button>
        <Button type="submit" disabled={pending || blocked}>
          {pending ? (
            <Spinner aria-hidden />
          ) : (
            <HugeiconsIcon
              icon={single ? RefreshIcon : AiMagicIcon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
          )}
          {pending
            ? t.extend.submitting
            : single
              ? t.editRetry.submit
              : t.extend.submit(count)}
        </Button>
      </DialogFooter>
    </form>
  )
}
