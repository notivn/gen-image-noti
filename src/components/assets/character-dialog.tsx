"use client"

// Add / edit a character. Add: pick or take a photo (preview opens the lightbox), name, tags -> the photo is prepared in
// the browser like Studio uploads (prepareImage: downscaled to the max upload edge, iPhone HEIC re-encoded to JPEG when
// the browser can decode it), goes to POST /assets/upload (sanitized server-side, progress shown), then
// createCharacter. Edit: name + tags only. Camera button on touch screens, "Kéo ảnh vào đây" only with a mouse.
// One component for phone (bottom sheet) and desktop (centered dialog) via ui/dialog.
import * as React from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import {
  Alert02Icon,
  Camera01Icon,
  CloudUploadIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { ZoomableImage } from "@/components/media"
import {
  prepareImage,
  UPLOAD_ACCEPT,
  uploadFileName,
} from "@/components/upload"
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
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"
import { CHARACTER_NAME_MAX, parseTags } from "@/lib/schemas/assets"

import type { CharacterActions, CharacterItem } from "./types"
import { uploadKhoFile, UploadFailure } from "./upload-file"

const t = tAssets.characters
const d = t.dialog

/** Longest edge sent from the browser when the page does not pass the image_processing setting. */
const DEFAULT_MAX_EDGE = 4096

export function CharacterDialog({
  open,
  onOpenChange,
  character,
  actions,
  maxUploadEdge = DEFAULT_MAX_EDGE,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null = add a new character */
  character: CharacterItem | null
  actions: CharacterActions
  /** image_processing.maxUploadEdge (the server would downscale to it anyway) */
  maxUploadEdge?: number
}) {
  const abortRef = React.useRef<AbortController | null>(null)
  const pendingRef = React.useRef(false)
  const close = (o: boolean) => {
    // closing while uploading cancels the upload
    if (!o && pendingRef.current) abortRef.current?.abort()
    onOpenChange(o)
  }
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {/* mounted only while open: every opening starts from a fresh form */}
        <CharacterForm
          character={character}
          actions={actions}
          maxUploadEdge={maxUploadEdge}
          abortRef={abortRef}
          pendingRef={pendingRef}
          onDone={() => onOpenChange(false)}
          onCancel={() => close(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function CharacterForm({
  character,
  actions,
  maxUploadEdge,
  abortRef,
  pendingRef,
  onDone,
  onCancel,
}: {
  character: CharacterItem | null
  actions: CharacterActions
  maxUploadEdge: number
  abortRef: React.RefObject<AbortController | null>
  pendingRef: React.RefObject<boolean>
  onDone: () => void
  onCancel: () => void
}) {
  const router = useRouter()
  const [file, setFile] = React.useState<File | null>(null)
  const [preview, setPreview] = React.useState<string | null>(null)
  const [name, setName] = React.useState(character?.name ?? "")
  const [tags, setTags] = React.useState(character?.tags.join(", ") ?? "")
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [progress, setProgress] = React.useState<number | null>(null)
  const [pending, setPendingState] = React.useState(false)
  const [dragging, setDragging] = React.useState(false)
  const [preparing, setPreparing] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const cameraRef = React.useRef<HTMLInputElement>(null)

  const setPending = (v: boolean) => {
    pendingRef.current = v
    setPendingState(v)
  }

  // revoke the blob: URL of the previous preview / on unmount
  React.useEffect(() => {
    if (!preview) return
    return () => URL.revokeObjectURL(preview)
  }, [preview])

  const pick = async (picked: File | undefined | null) => {
    if (!picked) return
    setError(null)
    setPreparing(true)
    let f: File = picked
    try {
      const blob = await prepareImage(picked, maxUploadEdge)
      if (blob !== picked)
        f = new File(
          [blob],
          uploadFileName(picked.name, blob, "nhan-vat.jpg"),
          { type: blob.type }
        )
    } finally {
      setPreparing(false)
    }
    setFile(f)
    setPreview(URL.createObjectURL(f))
    if (errors.file) setErrors(({ file: _, ...rest }) => rest)
    // a name to start from: file name without extension (users usually rename)
    if (!name.trim())
      setName(
        f.name
          .replace(/\.[^.]+$/, "")
          .replace(/[_-]+/g, " ")
          .slice(0, CHARACTER_NAME_MAX)
      )
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const next: Record<string, string> = {}
    if (!character && !file) next.file = d.imageRequired
    if (!name.trim()) next.name = tAssets.validation.nameRequired
    setErrors(next)
    if (Object.keys(next).length) return
    setPending(true)
    try {
      const tagList = parseTags(tags)
      if (character) {
        const res = await actions.update({
          id: character.id,
          name: name.trim(),
          tags: tagList,
        })
        if (!res.ok) {
          setErrors(res.fieldErrors ?? {})
          return setError(res.error)
        }
        toast.success(res.message ?? t.updated)
      } else {
        abortRef.current = new AbortController()
        setProgress(0)
        const up = await uploadKhoFile(
          file!,
          "character",
          setProgress,
          abortRef.current.signal
        )
        const res = await actions.create({
          assetId: up.assetId,
          name: name.trim(),
          tags: tagList,
        })
        if (!res.ok) {
          setErrors(res.fieldErrors ?? {})
          return setError(res.error)
        }
        toast.success(res.message ?? t.created)
      }
      onDone()
      router.refresh()
    } catch (err) {
      setError(err instanceof UploadFailure ? err.message : common.networkError)
    } finally {
      setPending(false)
      setProgress(null)
      abortRef.current = null
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{character ? d.editTitle : d.createTitle}</DialogTitle>
        <DialogDescription>
          {character ? d.editDescription : d.createDescription}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-4">
        {!character && (
          <Field data-invalid={errors.file ? true : undefined}>
            <FieldLabel htmlFor="character-file">{d.image}</FieldLabel>
            {preview ? (
              <div className="flex items-center gap-3">
                <ZoomableImage
                  images={[{ src: preview, alt: name || d.image }]}
                  className="size-24 shrink-0 overflow-hidden rounded-2xl bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- blob: preview */}
                  <img
                    src={preview}
                    alt={name || d.image}
                    className="size-24 object-cover"
                  />
                </ZoomableImage>
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="truncate text-sm text-muted-foreground">
                    {file?.name}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-fit pointer-coarse:h-10"
                    onClick={() => fileRef.current?.click()}
                    disabled={pending || preparing}
                  >
                    {preparing && <Spinner aria-hidden />}
                    {d.change}
                  </Button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  void pick(e.dataTransfer.files?.[0])
                }}
                className={cn(
                  "flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors",
                  dragging
                    ? "border-primary bg-primary/5"
                    : "border-border bg-muted/30",
                  errors.file && "border-destructive"
                )}
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-red/10 text-brand-ink">
                  <HugeiconsIcon
                    icon={CloudUploadIcon}
                    strokeWidth={2}
                    aria-hidden
                  />
                </span>
                <p className="hidden text-sm text-muted-foreground pointer-fine:block">
                  {d.dropHint}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    onClick={() => fileRef.current?.click()}
                    disabled={preparing}
                  >
                    {preparing && <Spinner aria-hidden />}
                    {d.pick}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="hidden h-10 pointer-coarse:inline-flex"
                    disabled={preparing}
                    onClick={() => cameraRef.current?.click()}
                  >
                    <HugeiconsIcon
                      icon={Camera01Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                    />
                    {d.takePhoto}
                  </Button>
                </div>
                <p className="text-[13px] text-muted-foreground">
                  {d.pickHint}
                </p>
              </div>
            )}
            <input
              ref={fileRef}
              id="character-file"
              type="file"
              accept={UPLOAD_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void pick(e.target.files?.[0])
                e.target.value = ""
              }}
            />
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="user"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void pick(e.target.files?.[0])
                e.target.value = ""
              }}
            />
            <FieldError>{errors.file}</FieldError>
          </Field>
        )}
        {character && (
          <div className="flex items-center gap-3">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-2xl bg-muted">
              <Image
                src={`/api/media/${character.assetId}`}
                alt={t.alt(character.name)}
                fill
                unoptimized
                sizes="64px"
                className="object-cover"
              />
            </div>
            <p className="min-w-0 truncate text-sm font-medium">
              {character.name}
            </p>
          </div>
        )}
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="character-name">{d.name}</FieldLabel>
          <Input
            id="character-name"
            value={name}
            maxLength={CHARACTER_NAME_MAX}
            placeholder={d.namePlaceholder}
            aria-invalid={errors.name ? true : undefined}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value)
              if (errors.name) setErrors(({ name: _, ...rest }) => rest)
            }}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>
        <Field data-invalid={errors.tags ? true : undefined}>
          <FieldLabel htmlFor="character-tags">{d.tags}</FieldLabel>
          <Input
            id="character-tags"
            value={tags}
            placeholder={d.tagsPlaceholder}
            autoComplete="off"
            onChange={(e) => setTags(e.target.value)}
          />
          <FieldDescription>{d.tagsHint}</FieldDescription>
          <FieldError>{errors.tags}</FieldError>
        </Field>
      </FieldGroup>
      {progress !== null && (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <Progress value={progress} aria-label={tAssets.uploading} />
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {tAssets.uploading} {progress}%
          </p>
        </div>
      )}
      {error && (
        <Alert variant="destructive" role="alert">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter className="[&>button]:h-10 sm:[&>button]:h-9">
        <Button type="button" variant="outline" onClick={onCancel}>
          {common.cancel}
        </Button>
        <Button type="submit" disabled={pending || preparing}>
          {pending && <Spinner aria-hidden />}
          {pending ? d.submitting : character ? d.submitEdit : d.submitCreate}
        </Button>
      </DialogFooter>
    </form>
  )
}
