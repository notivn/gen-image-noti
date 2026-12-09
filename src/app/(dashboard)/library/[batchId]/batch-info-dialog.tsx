"use client"
// "Sửa thông tin lô" (owner or admin): custom name (empty = the default title, shown as placeholder), folder
// ("Chưa phân loại" or a shared folder, with an inline "Tạo thư mục mới") and tags (chips + suggestions). One save
// writes the three (updateBatchInfoAction). Dialog on desktop, bottom sheet on phones (ui/dialog).
import * as React from "react"
import { useRouter } from "next/navigation"
import { Alert02Icon, FolderAddIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { TagInput } from "@/components/library/tag-input"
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
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { batchDefaultTitle } from "@/lib/batch-title"
import { common } from "@/lib/i18n/vi/common"
import { library as t } from "@/lib/i18n/vi/library"
import { zodFieldErrors } from "@/lib/schemas/auth"
import {
  addTags,
  BATCH_NAME_MAX,
  BATCH_TAG_MAX,
  BATCH_TAGS_MAX,
  FOLDER_NAME_MAX,
  folderNameSchema,
  updateBatchInfoSchema,
} from "@/lib/schemas/library"

import type { BatchActions, BatchDetail, FolderOption } from "./types"

const NO_FOLDER = "__none__"

async function call<T>(p: Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await p
  } catch {
    return { ok: false, error: common.networkError }
  }
}

export function BatchInfoDialog({
  batch,
  folders,
  tagSuggestions,
  open,
  onOpenChange,
  actions,
}: {
  batch: BatchDetail
  folders: FolderOption[]
  tagSuggestions: string[]
  open: boolean
  onOpenChange: (open: boolean) => void
  actions: Pick<BatchActions, "updateInfo" | "createFolder">
}) {
  const [pending, setPending] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {/* the form mounts on each open, so it always starts from the saved values */}
        <BatchInfoForm
          batch={batch}
          folders={folders}
          tagSuggestions={tagSuggestions}
          actions={actions}
          onClose={() => onOpenChange(false)}
          onPendingChange={setPending}
        />
      </DialogContent>
    </Dialog>
  )
}

function BatchInfoForm({
  batch,
  folders: initialFolders,
  tagSuggestions,
  actions,
  onClose,
  onPendingChange,
}: {
  batch: BatchDetail
  folders: FolderOption[]
  tagSuggestions: string[]
  actions: Pick<BatchActions, "updateInfo" | "createFolder">
  onClose: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const router = useRouter()
  const [name, setName] = React.useState(batch.name ?? "")
  const [folders, setFolders] = React.useState(() => {
    // the batch's folder stays selectable even if the list came without it
    const list = [...initialFolders]
    if (batch.folderId && !list.some((f) => f.id === batch.folderId))
      list.unshift({ id: batch.folderId, name: batch.folderName ?? "" })
    return list
  })
  const [folderId, setFolderId] = React.useState(batch.folderId ?? NO_FOLDER)
  const [tags, setTags] = React.useState<string[]>(batch.tags)
  const [tagText, setTagText] = React.useState("")
  const [tagError, setTagError] = React.useState<string | null>(null)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startPending] = React.useTransition()

  // inline "Tạo thư mục mới"
  const [creating, setCreating] = React.useState(false)
  const [folderName, setFolderName] = React.useState("")
  const [folderError, setFolderError] = React.useState<string | null>(null)
  const [folderPending, startFolder] = React.useTransition()

  const idp = React.useId()

  const createFolder = () => {
    if (folderPending) return
    const parsed = folderNameSchema.safeParse(folderName)
    if (!parsed.success) {
      setFolderError(
        parsed.error.issues[0]?.message ?? t.validation.folderNameRequired
      )
      return
    }
    setFolderError(null)
    startFolder(async () => {
      const res = await call(actions.createFolder({ name: parsed.data }))
      if (!res.ok) {
        setFolderError(res.error)
        return
      }
      toast.success(res.message ?? t.toast.folderCreated(res.data.name))
      setFolders((list) =>
        [...list, res.data].sort((a, b) =>
          a.name.localeCompare(b.name, "vi", { sensitivity: "base" })
        )
      )
      setFolderId(res.data.id)
      setFolderName("")
      setCreating(false)
    })
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    // text typed in the tag box but not added yet counts too
    let allTags = tags
    if (tagText.trim()) {
      const res = addTags(tags, tagText)
      if (res.error) {
        setTagError(res.error)
        return
      }
      allTags = res.tags
      setTags(res.tags)
      setTagText("")
    }
    const input = {
      batchId: batch.id,
      name,
      folderId: folderId === NO_FOLDER ? null : folderId,
      tags: allTags,
    }
    const parsed = updateBatchInfoSchema.safeParse(input)
    if (!parsed.success) {
      const fe = zodFieldErrors(parsed.error)
      setErrors(fe)
      const tagIssue = Object.entries(fe).find(([k]) => k.startsWith("tags"))
      if (tagIssue) setTagError(tagIssue[1])
      return
    }
    setErrors({})
    setError(null)
    onPendingChange(true)
    startPending(async () => {
      const res = await call(actions.updateInfo(input))
      onPendingChange(false)
      if (!res.ok) {
        setError(res.error)
        setErrors(res.fieldErrors ?? {})
        return
      }
      toast.success(res.message ?? t.toast.infoSaved)
      onClose()
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{t.edit.title}</DialogTitle>
        <DialogDescription>{t.edit.description}</DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-5">
        <Field data-invalid={!!errors.name || undefined}>
          <FieldLabel htmlFor={`${idp}-name`}>{t.edit.name}</FieldLabel>
          <Input
            id={`${idp}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={batchDefaultTitle(batch)}
            maxLength={BATCH_NAME_MAX + 20}
            autoComplete="off"
            enterKeyHint="next"
            aria-invalid={!!errors.name || undefined}
            aria-describedby={`${idp}-name-hint`}
            className="h-10 text-base md:text-sm"
          />
          <FieldDescription id={`${idp}-name-hint`}>
            {t.edit.nameHint}
          </FieldDescription>
          <FieldError>{errors.name}</FieldError>
        </Field>

        <Field data-invalid={!!errors.folderId || undefined}>
          <FieldLabel htmlFor={`${idp}-folder`}>{t.edit.folder}</FieldLabel>
          <div className="flex flex-col gap-2 sm:flex-row">
            {/* remount when a folder is created here: Radix Select does not pick up the label of an item that mounts
                together with its value */}
            <Select
              key={folders.length}
              value={folderId}
              onValueChange={setFolderId}
            >
              <SelectTrigger
                id={`${idp}-folder`}
                className="w-full min-w-0 sm:flex-1"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_FOLDER}>{t.edit.folderNone}</SelectItem>
                {folders.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!creating && (
              <Button
                type="button"
                variant="outline"
                className="h-10 shrink-0 sm:h-9 sm:self-center"
                onClick={() => setCreating(true)}
              >
                <HugeiconsIcon
                  icon={FolderAddIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {t.edit.newFolder}
              </Button>
            )}
          </div>
          {creating && (
            <div className="flex flex-col gap-1.5 rounded-xl bg-muted/50 p-2">
              <label htmlFor={`${idp}-new-folder`} className="sr-only">
                {t.edit.newFolderLabel}
              </label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id={`${idp}-new-folder`}
                  value={folderName}
                  onChange={(e) => {
                    setFolderName(e.target.value)
                    if (folderError) setFolderError(null)
                  }}
                  onKeyDown={(e) => {
                    // Enter creates the folder, not the whole form
                    if (e.key === "Enter") {
                      e.preventDefault()
                      createFolder()
                    } else if (e.key === "Escape") {
                      e.preventDefault()
                      e.stopPropagation()
                      setCreating(false)
                    }
                  }}
                  placeholder={t.edit.newFolderLabel}
                  maxLength={FOLDER_NAME_MAX + 20}
                  autoFocus
                  autoComplete="off"
                  enterKeyHint="done"
                  aria-invalid={!!folderError || undefined}
                  className="h-10 min-w-0 flex-1 basis-40 bg-card text-base md:text-sm"
                />
                <div className="flex gap-2 max-sm:w-full">
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 max-sm:flex-1"
                    onClick={() => {
                      setCreating(false)
                      setFolderError(null)
                    }}
                    aria-label={t.edit.newFolderCancel}
                  >
                    {common.cancel}
                  </Button>
                  <Button
                    type="button"
                    className="h-10 max-sm:flex-1"
                    onClick={createFolder}
                    disabled={folderPending}
                  >
                    {folderPending && <Spinner aria-hidden />}
                    {t.edit.newFolderCreate}
                  </Button>
                </div>
              </div>
              {folderError && (
                <p role="alert" className="text-sm text-destructive">
                  {folderError}
                </p>
              )}
            </div>
          )}
          <FieldError>{errors.folderId}</FieldError>
        </Field>

        <Field data-invalid={!!tagError || undefined}>
          <div className="flex items-baseline justify-between gap-2">
            <FieldLabel htmlFor={`${idp}-tags`}>{t.edit.tags}</FieldLabel>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t.edit.tagsCount(tags.length, BATCH_TAGS_MAX)}
            </span>
          </div>
          <TagInput
            id={`${idp}-tags`}
            value={tags}
            onChange={setTags}
            text={tagText}
            onTextChange={setTagText}
            suggestions={tagSuggestions}
            error={tagError}
            onError={setTagError}
            describedBy={`${idp}-tags-hint`}
          />
          <FieldDescription id={`${idp}-tags-hint`}>
            {t.edit.tagsHint(BATCH_TAGS_MAX, BATCH_TAG_MAX)}
          </FieldDescription>
          <FieldError>{tagError}</FieldError>
        </Field>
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
        <Button type="submit" disabled={pending}>
          {pending && <Spinner aria-hidden />}
          {pending ? t.edit.saving : t.edit.save}
        </Button>
      </DialogFooter>
    </form>
  )
}
