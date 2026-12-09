"use client"
// "Thư mục" on /library: the trigger button + a dialog (bottom sheet on phones) to create, rename and delete the shared
// folders. Everyone may create; rename / delete only for the folder's creator or an admin (canManage from the server,
// re-checked by the actions). Deleting asks first (ConfirmDialog) and never deletes batches: they become
// "Chưa phân loại". A folder name opens the list filtered by that folder.
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Delete02Icon,
  Folder01Icon,
  FolderManagementIcon,
  PencilEdit02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { ConfirmDialog, EmptyState } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { common } from "@/lib/i18n/vi/common"
import { library as t } from "@/lib/i18n/vi/library"
import {
  FOLDER_NAME_MAX,
  folderNameSchema,
  libraryFiltersQuery,
} from "@/lib/schemas/library"
import type { FolderView } from "@/server/services/batch-organize"

export interface FolderActions {
  create: (
    input: unknown
  ) => Promise<ActionResult<{ id: string; name: string }>>
  rename: (
    input: unknown
  ) => Promise<ActionResult<{ id: string; name: string }>>
  remove: (input: unknown) => Promise<ActionResult<{ unfiled: number }>>
}

async function call<T>(p: Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await p
  } catch {
    return { ok: false, error: common.networkError }
  }
}

export function FoldersDialog({
  folders,
  actions,
}: {
  folders: FolderView[]
  actions: FolderActions
}) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [name, setName] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [creating, startCreate] = React.useTransition()
  const [editing, setEditing] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState<FolderView | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const inputId = React.useId()

  const create = (e: React.FormEvent) => {
    e.preventDefault()
    if (creating) return
    const parsed = folderNameSchema.safeParse(name)
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? t.validation.folderNameRequired
      )
      inputRef.current?.focus()
      return
    }
    setError(null)
    startCreate(async () => {
      const res = await call(actions.create({ name: parsed.data }))
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success(res.message ?? t.toast.folderCreated(res.data.name))
      setName("")
      router.refresh()
    })
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) {
            setEditing(null)
            setError(null)
          }
        }}
      >
        <DialogTrigger asChild>
          <Button variant="outline" className="max-sm:flex-1">
            <HugeiconsIcon
              icon={FolderManagementIcon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            {t.folders.manage}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t.folders.title}</DialogTitle>
            <DialogDescription>{t.folders.description}</DialogDescription>
          </DialogHeader>

          <form onSubmit={create} noValidate>
            <Field data-invalid={!!error || undefined}>
              <FieldLabel htmlFor={inputId}>{t.folders.newLabel}</FieldLabel>
              <div className="flex gap-2">
                <Input
                  ref={inputRef}
                  id={inputId}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (error) setError(null)
                  }}
                  placeholder={t.folders.newPlaceholder}
                  maxLength={FOLDER_NAME_MAX + 20}
                  autoComplete="off"
                  enterKeyHint="done"
                  // typing while the folder is being created would end up in the next name
                  readOnly={creating}
                  aria-invalid={!!error || undefined}
                  className="h-10 min-w-0 flex-1 text-base md:text-sm"
                />
                <Button
                  type="submit"
                  className="h-10 shrink-0"
                  disabled={creating}
                >
                  {creating && <Spinner aria-hidden />}
                  {t.folders.create}
                </Button>
              </div>
              <FieldError>{error}</FieldError>
            </Field>
          </form>

          {folders.length === 0 ? (
            <EmptyState
              icon={Folder01Icon}
              title={t.folders.emptyTitle}
              description={t.folders.emptyDescription}
              bordered
              className="p-6 md:p-6"
              action={
                <Button
                  variant="outline"
                  className="h-10 md:h-9"
                  onClick={() => inputRef.current?.focus()}
                >
                  {t.folders.emptyAction}
                </Button>
              }
            />
          ) : (
            <ul
              aria-label={t.folders.listLabel}
              className="-mx-1 flex flex-col divide-y"
            >
              {folders.map((f) =>
                editing === f.id ? (
                  <li key={f.id} className="px-1 py-2">
                    <RenameForm
                      folder={f}
                      rename={actions.rename}
                      onDone={(changed) => {
                        setEditing(null)
                        if (changed) router.refresh()
                      }}
                    />
                  </li>
                ) : (
                  <li
                    key={f.id}
                    className="flex min-h-14 items-center gap-2 px-1 py-2"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                      <HugeiconsIcon
                        icon={Folder01Icon}
                        strokeWidth={2}
                        className="size-4"
                        aria-hidden
                      />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <Link
                        href={`/library${libraryFiltersQuery({ folder: f.id })}`}
                        onClick={() => setOpen(false)}
                        aria-label={t.folders.open(f.name)}
                        className="truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        {f.name}
                      </Link>
                      <p className="truncate text-[13px] leading-5 text-muted-foreground tabular-nums">
                        {t.folders.count(f.batchCount)}
                        {f.createdByName &&
                          ` · ${t.folders.by(f.createdByName)}`}
                      </p>
                    </div>
                    {f.canManage && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t.folders.renameLabel(f.name)}
                          title={t.folders.rename}
                          className="pointer-coarse:size-10"
                          onClick={() => setEditing(f.id)}
                        >
                          <HugeiconsIcon
                            icon={PencilEdit02Icon}
                            strokeWidth={2}
                            aria-hidden
                          />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t.folders.deleteLabel(f.name)}
                          title={t.folders.delete}
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive pointer-coarse:size-10"
                          onClick={() => {
                            setDeleting(f)
                            setConfirmOpen(true)
                          }}
                        >
                          <HugeiconsIcon
                            icon={Delete02Icon}
                            strokeWidth={2}
                            aria-hidden
                          />
                        </Button>
                      </div>
                    )}
                  </li>
                )
              )}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen && !!deleting}
        onOpenChange={setConfirmOpen}
        title={t.folders.confirmDeleteTitle(deleting?.name ?? "")}
        description={t.folders.confirmDeleteDescription(
          deleting?.batchCount ?? 0
        )}
        confirmLabel={t.folders.confirmDeleteConfirm}
        destructive
        onConfirm={async () => {
          if (!deleting) return false
          const res = await call(actions.remove({ folderId: deleting.id }))
          if (!res.ok) {
            toast.error(res.error)
            return false
          }
          toast.success(res.message ?? t.toast.folderDeleted)
          router.refresh()
          return true
        }}
      />
    </>
  )
}

function RenameForm({
  folder,
  rename,
  onDone,
}: {
  folder: FolderView
  rename: FolderActions["rename"]
  onDone: (changed: boolean) => void
}) {
  const [value, setValue] = React.useState(folder.name)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()
  const id = React.useId()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (pending) return
    const parsed = folderNameSchema.safeParse(value)
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? t.validation.folderNameRequired
      )
      return
    }
    if (parsed.data === folder.name) return onDone(false)
    start(async () => {
      const res = await call(rename({ folderId: folder.id, name: parsed.data }))
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success(res.message ?? t.toast.folderRenamed)
      onDone(true)
    })
  }

  return (
    <form onSubmit={submit} noValidate>
      <Field data-invalid={!!error || undefined}>
        <FieldLabel htmlFor={id} className="sr-only">
          {t.folders.renameInput(folder.name)}
        </FieldLabel>
        <div className="flex flex-wrap gap-2">
          <Input
            id={id}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              if (error) setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault()
                e.stopPropagation()
                onDone(false)
              }
            }}
            autoFocus
            autoComplete="off"
            enterKeyHint="done"
            maxLength={FOLDER_NAME_MAX + 20}
            aria-invalid={!!error || undefined}
            className="h-10 min-w-0 flex-1 basis-48 text-base md:text-sm"
          />
          <div className="flex gap-2 max-sm:w-full">
            <Button
              type="button"
              variant="outline"
              className="h-10 text-foreground max-sm:flex-1"
              onClick={() => onDone(false)}
              disabled={pending}
              aria-label={t.folders.cancelRename}
            >
              {common.cancel}
            </Button>
            <Button
              type="submit"
              className="h-10 max-sm:flex-1"
              disabled={pending}
            >
              {pending && <Spinner aria-hidden />}
              {t.folders.save}
            </Button>
          </div>
        </div>
        <FieldError>{error}</FieldError>
      </Field>
    </form>
  )
}
