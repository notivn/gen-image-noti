"use client"

// Variation list of a prompt template: one auto-growing field per variation, move up / down, remove, add, and
// "Dán nhiều dòng" (bulk paste, one per line: replace the list or append). Touch targets >= 40 px on phones.
import * as React from "react"
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  ClipboardPasteIcon,
  Delete02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"
import { parseVariationLines, VARIATIONS_MAX } from "@/lib/schemas/assets"

const t = tAssets.prompts.fields

/** Each row carries a stable key so React keeps focus while rows move. */
export interface VariationRow {
  key: string
  text: string
}

let seq = 0
export function toRows(list: readonly string[]): VariationRow[] {
  return list.map((text) => ({ key: `v${++seq}`, text }))
}

export function VariationsEditor({
  rows,
  onChange,
  errors,
  readOnly,
}: {
  rows: VariationRow[]
  onChange: (rows: VariationRow[]) => void
  /** "variations.3" -> message */
  errors?: Record<string, string>
  readOnly?: boolean
}) {
  const [bulkOpen, setBulkOpen] = React.useState(false)
  const lastAdded = React.useRef<string | null>(null)
  const listRef = React.useRef<HTMLOListElement>(null)

  React.useEffect(() => {
    if (!lastAdded.current) return
    const el = listRef.current?.querySelector<HTMLTextAreaElement>(
      `[data-row="${lastAdded.current}"]`
    )
    el?.focus()
    lastAdded.current = null
  }, [rows])

  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= rows.length) return
    const next = rows.slice()
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    onChange(next)
  }

  const add = () => {
    const [row] = toRows([""])
    lastAdded.current = row!.key
    onChange([...rows, row!])
  }

  if (readOnly) {
    return rows.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t.noVariations}</p>
    ) : (
      <ol className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <li
            key={r.key}
            className="flex gap-3 rounded-xl border bg-muted/30 px-3 py-2.5 text-sm"
          >
            <span className="w-5 shrink-0 text-right text-muted-foreground tabular-nums">
              {i + 1}
            </span>
            <span className="min-w-0 break-words">{r.text}</span>
          </li>
        ))}
      </ol>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
          {t.noVariations}
        </p>
      ) : (
        <ol ref={listRef} className="flex flex-col gap-2">
          {rows.map((r, i) => {
            const err = errors?.[`variations.${i}`]
            const id = `variation-${r.key}`
            return (
              <li key={r.key} className="flex flex-col gap-1">
                <div className="flex items-start gap-1.5">
                  <label htmlFor={id} className="sr-only">
                    {t.variation(i + 1)}
                  </label>
                  <span
                    aria-hidden
                    className="mt-2.5 w-5 shrink-0 text-right text-[13px] text-muted-foreground tabular-nums"
                  >
                    {i + 1}
                  </span>
                  <Textarea
                    id={id}
                    data-row={r.key}
                    rows={1}
                    value={r.text}
                    placeholder={i === 0 ? t.variationPlaceholder : undefined}
                    maxLength={400}
                    aria-invalid={err ? true : undefined}
                    className="min-h-10 flex-1 py-2"
                    onChange={(e) =>
                      onChange(
                        rows.map((x) =>
                          x.key === r.key
                            ? { ...x, text: e.target.value.replace(/\n/g, " ") }
                            : x
                        )
                      )
                    }
                    onKeyDown={(e) => {
                      // Enter adds the next variation (one line each)
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault()
                        if (
                          i === rows.length - 1 &&
                          rows.length < VARIATIONS_MAX
                        )
                          add()
                        else
                          listRef.current
                            ?.querySelector<HTMLTextAreaElement>(
                              `[data-row="${rows[i + 1]?.key}"]`
                            )
                            ?.focus()
                      }
                    }}
                  />
                  <div className="flex shrink-0 items-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-10 md:size-9"
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                      aria-label={t.moveUp(i + 1)}
                    >
                      <HugeiconsIcon
                        icon={ArrowUp01Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-10 md:size-9"
                      disabled={i === rows.length - 1}
                      onClick={() => move(i, 1)}
                      aria-label={t.moveDown(i + 1)}
                    >
                      <HugeiconsIcon
                        icon={ArrowDown01Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-10 text-muted-foreground hover:text-destructive md:size-9"
                      onClick={() =>
                        onChange(rows.filter((x) => x.key !== r.key))
                      }
                      aria-label={t.remove(i + 1)}
                    >
                      <HugeiconsIcon
                        icon={Delete02Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </Button>
                  </div>
                </div>
                {err && (
                  <p className="pl-7 text-[13px] text-destructive-strong">
                    {err}
                  </p>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {errors?.variations && (
        <p role="alert" className="text-[13px] text-destructive-strong">
          {errors.variations}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-10"
          onClick={add}
          disabled={rows.length >= VARIATIONS_MAX}
        >
          <HugeiconsIcon
            icon={Add01Icon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          {t.addVariation}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="pointer-coarse:h-10"
          onClick={() => setBulkOpen(true)}
        >
          <HugeiconsIcon
            icon={ClipboardPasteIcon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          {t.bulkPaste}
        </Button>
      </div>
      <BulkPasteDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onApply={(list, mode) => {
          const existing = mode === "append" ? rows : []
          const merged = parseVariationLines(
            [...existing.map((r) => r.text), ...list].join("\n")
          )
          // keep the keys of unchanged leading rows (focus / animation stability)
          onChange(
            merged.map((text, i) =>
              existing[i]?.text === text ? existing[i]! : toRows([text])[0]!
            )
          )
        }}
      />
    </div>
  )
}

function BulkPasteDialog({
  open,
  onOpenChange,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onApply: (list: string[], mode: "replace" | "append") => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {/* mounted only while open: the paste box starts empty every time */}
        <BulkPasteBody onApply={onApply} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function BulkPasteBody({
  onApply,
  onClose,
}: {
  onApply: (list: string[], mode: "replace" | "append") => void
  onClose: () => void
}) {
  const [text, setText] = React.useState("")
  const parsed = parseVariationLines(text)
  const apply = (mode: "replace" | "append") => {
    onApply(parsed, mode)
    onClose()
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t.bulkTitle}</DialogTitle>
        <DialogDescription>{t.bulkDescription}</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="bulk-variations">{t.bulkLabel}</FieldLabel>
        <Textarea
          id="bulk-variations"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="max-h-[50dvh] min-h-40 font-mono text-[13px] md:text-[13px]"
          spellCheck={false}
        />
        <FieldDescription aria-live="polite">
          {t.bulkCount(parsed.length)}
        </FieldDescription>
      </Field>
      <DialogFooter className="[&>button]:h-10 sm:[&>button]:h-9">
        <Button type="button" variant="ghost" onClick={onClose}>
          {common.cancel}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => apply("replace")}
          disabled={parsed.length === 0}
        >
          {t.bulkReplace}
        </Button>
        <Button
          type="button"
          onClick={() => apply("append")}
          disabled={parsed.length === 0}
        >
          {t.bulkAppend}
        </Button>
      </DialogFooter>
    </>
  )
}
