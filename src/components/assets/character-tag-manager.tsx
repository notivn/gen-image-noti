"use client"

// Kho -> Nhân vật (or Ảnh nền, kind="background") -> "Quản lý nhãn": add several labels at once ("nữ, 25-30 tuổi"),
// see how many characters use each,
// rename (inline) / delete (confirm; removed from every character). Everyone may add; rename / delete are admin only
// (the server enforces it too). Bottom sheet on phones, centered dialog on desktop (ui/dialog).
import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Delete02Icon,
  Edit02Icon,
  PlusSignIcon,
  Tag01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { common } from "@/lib/i18n/vi/common"
import { CHARACTER_TAG_MAX, splitTagInput } from "@/lib/schemas/assets"

import { khoTexts, type KhoKind } from "./kho-kind"
import type { CharacterActions, CharacterTagItem } from "./types"

export function CharacterTagManagerButton({
  tags,
  actions,
  isAdmin,
  kind = "character",
}: {
  tags: CharacterTagItem[]
  actions: CharacterActions
  isAdmin: boolean
  kind?: KhoKind
}) {
  const t = khoTexts(kind).tags
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-10 shrink-0 md:h-9"
        onClick={() => setOpen(true)}
      >
        <HugeiconsIcon
          icon={Tag01Icon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {t.manage}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.title}</DialogTitle>
            <DialogDescription>{t.description}</DialogDescription>
          </DialogHeader>
          <TagManager
            tags={tags}
            actions={actions}
            isAdmin={isAdmin}
            kind={kind}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}

function TagManager({
  tags,
  actions,
  isAdmin,
  kind,
}: {
  tags: CharacterTagItem[]
  actions: CharacterActions
  isAdmin: boolean
  kind: KhoKind
}) {
  const router = useRouter()
  const { tags: t, items } = khoTexts(kind)
  const [draft, setDraft] = React.useState("")
  const [adding, setAdding] = React.useState(false)
  const [editing, setEditing] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState<CharacterTagItem | null>(null)
  const [deleteOpen, setDeleteOpen] = React.useState(false)

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const names = splitTagInput(draft)
    if (!names.length) return
    setAdding(true)
    const res = await actions.createTags({ names }).catch(() => null)
    setAdding(false)
    if (!res) return toast.error(common.networkError)
    if (!res.ok) return toast.error(res.error)
    toast.success(res.message ?? t.created(res.data.created))
    setDraft("")
    router.refresh()
  }

  async function remove() {
    if (!deleting) return false
    const res = await actions.removeTag({ id: deleting.id }).catch(() => null)
    if (!res) {
      toast.error(common.networkError)
      return false
    }
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    toast.success(res.message ?? t.deleted)
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} noValidate>
        <Field>
          <FieldLabel htmlFor="character-tag-new">{t.addLabel}</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="character-tag-new"
              value={draft}
              placeholder={t.addPlaceholder}
              autoComplete="off"
              className="h-10 sm:h-9"
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              className="h-10 shrink-0 sm:h-9"
              disabled={adding || !draft.trim()}
            >
              {adding ? (
                <Spinner aria-hidden />
              ) : (
                <HugeiconsIcon
                  icon={PlusSignIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
              )}
              {t.add}
            </Button>
          </div>
          <FieldDescription>
            {t.addHint}
            {!isAdmin && ` ${t.adminHint}`}
          </FieldDescription>
        </Field>
      </form>
      {tags.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          {t.empty}
        </p>
      ) : (
        <ul
          aria-label={t.listLabel}
          className="flex flex-col divide-y rounded-xl border"
        >
          {tags.map((tag) =>
            editing === tag.id ? (
              <li key={tag.id} className="p-2">
                <RenameRow
                  tag={tag}
                  actions={actions}
                  kind={kind}
                  onDone={() => setEditing(null)}
                />
              </li>
            ) : (
              <li
                key={tag.id}
                className="flex min-h-12 items-center gap-2 py-1 pr-1 pl-3"
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">
                    {tag.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t.usage(tag.count)}
                  </span>
                </div>
                {isAdmin && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 pointer-coarse:size-10"
                      aria-label={t.rename(tag.name)}
                      title={t.rename(tag.name)}
                      onClick={() => setEditing(tag.id)}
                    >
                      <HugeiconsIcon
                        icon={Edit02Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 text-destructive pointer-coarse:size-10"
                      aria-label={t.remove(tag.name)}
                      title={t.remove(tag.name)}
                      onClick={() => {
                        setDeleting(tag)
                        setDeleteOpen(true)
                      }}
                    >
                      <HugeiconsIcon
                        icon={Delete02Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </Button>
                  </>
                )}
              </li>
            )
          )}
        </ul>
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t.deleteTitle(deleting?.name ?? "")}
        description={t.deleteDescription(deleting?.count ?? 0)}
        confirmLabel={items.delete}
        destructive
        onConfirm={remove}
      />
    </div>
  )
}

function RenameRow({
  tag,
  actions,
  kind,
  onDone,
}: {
  tag: CharacterTagItem
  actions: CharacterActions
  kind: KhoKind
  onDone: () => void
}) {
  const router = useRouter()
  const t = khoTexts(kind).tags
  const [name, setName] = React.useState(tag.name)
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setPending(true)
    const res = await actions
      .renameTag({ id: tag.id, name: name.trim() })
      .catch(() => null)
    setPending(false)
    if (!res) return setError(common.networkError)
    if (!res.ok) return setError(res.fieldErrors?.name ?? res.error)
    if (res.data.changed) toast.success(res.message ?? t.renamed)
    onDone()
    router.refresh()
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          value={name}
          maxLength={CHARACTER_TAG_MAX}
          autoFocus
          aria-label={t.rename(tag.name)}
          aria-invalid={error ? true : undefined}
          className="h-10 sm:h-9"
          onChange={(e) => {
            setName(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation()
              onDone()
            }
          }}
        />
        <Button
          type="submit"
          variant="outline"
          className="h-10 shrink-0 sm:h-9"
          disabled={pending || !name.trim()}
        >
          {pending && <Spinner aria-hidden />}
          {t.renameSave}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-10 shrink-0 sm:h-9"
          onClick={onDone}
        >
          {common.cancel}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}
