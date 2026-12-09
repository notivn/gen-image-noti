"use client"
// Free-text tag input: chips + a text box. Enter or comma adds the typed tag (a paste with commas adds several),
// Backspace in an empty box removes the last chip, each chip has a remove button (40px on touch screens). Tags are
// normalized + de-duplicated case-insensitively (src/lib/schemas/library.ts). Suggestions (existing tags) show under
// the box, filtered by what is typed. The typed text is controlled by the parent so a form can add it on submit.
import * as React from "react"
import { Cancel01Icon, PlusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { library as t } from "@/lib/i18n/vi/library"
import { addTags, BATCH_TAGS_MAX, tagKey } from "@/lib/schemas/library"

export function TagInput({
  id,
  value,
  onChange,
  text,
  onTextChange,
  suggestions,
  error,
  onError,
  describedBy,
}: {
  id: string
  value: string[]
  onChange: (tags: string[]) => void
  /** what is typed but not added yet (the form adds it on submit) */
  text: string
  onTextChange: (text: string) => void
  suggestions: string[]
  error?: string | null
  onError: (error: string | null) => void
  describedBy?: string
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const full = value.length >= BATCH_TAGS_MAX
  const chosen = new Set(value.map(tagKey))
  const query = tagKey(text)
  const shown = suggestions
    .filter((s) => !chosen.has(tagKey(s)))
    .filter((s) => !query || tagKey(s).includes(query))
    .slice(0, 12)

  const commit = (typed: string) => {
    const res = addTags(value, typed)
    onError(res.error)
    if (res.tags !== value) onChange(res.tags)
    if (!res.error || res.tags.length >= BATCH_TAGS_MAX) onTextChange("")
  }

  const remove = (tag: string) => {
    onChange(value.filter((v) => tagKey(v) !== tagKey(tag)))
    onError(null)
    inputRef.current?.focus()
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "flex min-h-10 flex-wrap items-center gap-1.5 rounded-xl border border-input bg-transparent px-1.5 py-1 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20 dark:bg-input/30",
          error &&
            "border-destructive ring-destructive/20 focus-within:border-destructive"
        )}
        onClick={(e) => {
          if (e.target === e.currentTarget) inputRef.current?.focus()
        }}
      >
        {value.length > 0 && (
          <ul aria-label={t.edit.tags} className="contents">
            {value.map((tag) => (
              <li
                key={tagKey(tag)}
                className="inline-flex h-7 max-w-full min-w-0 items-center gap-0.5 rounded-full bg-muted pl-2.5 text-sm text-foreground pointer-coarse:h-10"
              >
                <span className="truncate">{tag}</span>
                <button
                  type="button"
                  onClick={() => remove(tag)}
                  aria-label={t.edit.removeTag(tag)}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:size-10"
                >
                  <HugeiconsIcon
                    icon={Cancel01Icon}
                    strokeWidth={2}
                    className="size-3.5"
                    aria-hidden
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={inputRef}
          id={id}
          value={text}
          disabled={full}
          onChange={(e) => {
            const v = e.target.value
            // a comma (typed or pasted) adds what is before it
            if (/[,;\n]/.test(v)) commit(v)
            else {
              onTextChange(v)
              if (error) onError(null)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              if (text.trim()) commit(text)
            } else if (e.key === "Backspace" && !text && value.length > 0) {
              e.preventDefault()
              onChange(value.slice(0, -1))
              onError(null)
            }
          }}
          onBlur={() => {
            if (text.trim()) commit(text)
          }}
          placeholder={
            full
              ? t.edit.tagsCount(value.length, BATCH_TAGS_MAX)
              : t.edit.tagsPlaceholder
          }
          autoComplete="off"
          enterKeyHint="enter"
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className="h-8 min-w-32 flex-1 bg-transparent px-1.5 text-base outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed md:text-sm"
        />
      </div>
      {shown.length > 0 && !full && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[13px] leading-5 text-muted-foreground">
            {t.edit.suggestions}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {shown.map((s) => (
              <li key={tagKey(s)}>
                <button
                  type="button"
                  // keep the focus in the text box (no blur-commit of half-typed text)
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const res = addTags(value, s)
                    onChange(res.tags)
                    onError(res.error)
                    onTextChange("")
                  }}
                  aria-label={t.edit.addTag(s)}
                  className="inline-flex h-8 max-w-56 items-center gap-1 rounded-full border border-dashed px-2.5 text-sm text-foreground/80 outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10"
                >
                  <HugeiconsIcon
                    icon={PlusSignIcon}
                    strokeWidth={2}
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="truncate">{s}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
