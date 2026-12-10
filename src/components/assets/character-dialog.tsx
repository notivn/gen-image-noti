"use client"

// Add / edit a character (or, with kind="background", a background of Kho -> Ảnh nền: same form, other texts): 1-12
// sample photos (poses / angles; each generated image picks one at random), name, labels (ticked from the catalog or
// typed, TagPicker). Photos are
// picked (several at once), taken with the camera or dropped, prepared in the browser like Studio uploads
// (prepareImage: downscaled to the max upload edge, iPhone HEIC re-encoded to JPEG when the browser can decode it),
// uploaded one by one to POST /assets/upload (sanitized server-side, progress shown), then createCharacter /
// updateCharacter with the ordered asset ids (first = cover). Every thumbnail opens the lightbox; the creator can remove
// a photo or make it the cover. Camera button on touch screens, "Kéo ảnh vào đây" only with a mouse.
// One component for phone (bottom sheet) and desktop (centered dialog) via ui/dialog.
import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Alert02Icon,
  Camera01Icon,
  Cancel01Icon,
  CloudUploadIcon,
  PlusSignIcon,
  StarIcon,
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
import {
  CHARACTER_IMAGES_MAX,
  CHARACTER_NAME_MAX,
  CHARACTER_TAGS_MAX,
  parseTags,
} from "@/lib/schemas/assets"

import { khoTexts, type KhoKind } from "./kho-kind"
import { TagPicker } from "./tag-picker"
import type { CharacterActions, CharacterItem } from "./types"
import { mediaUrl, uploadKhoFile, UploadFailure } from "./upload-file"

/** Longest edge sent from the browser when the page does not pass the image_processing setting. */
const DEFAULT_MAX_EDGE = 4096

/** One sample photo in the form: already stored (assetId) or picked here and not uploaded yet (file + blob: URL). */
interface Photo {
  key: string
  src: string
  assetId?: string
  file?: File
  width?: number
  height?: number
}

export function CharacterDialog({
  open,
  onOpenChange,
  character,
  actions,
  maxUploadEdge = DEFAULT_MAX_EDGE,
  tagOptions = [],
  kind = "character",
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null = add a new character */
  character: CharacterItem | null
  actions: CharacterActions
  /** image_processing.maxUploadEdge (the server would downscale to it anyway) */
  maxUploadEdge?: number
  /** label catalog (Quản lý nhãn) to tick from */
  tagOptions?: readonly string[]
  /** Nhân vật (default) or Ảnh nền */
  kind?: KhoKind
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
          tagOptions={tagOptions}
          kind={kind}
          abortRef={abortRef}
          pendingRef={pendingRef}
          onDone={() => onOpenChange(false)}
          onCancel={() => close(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function storedPhotos(character: CharacterItem | null): Photo[] {
  if (!character) return []
  const list = character.images.length
    ? character.images
    : [
        {
          assetId: character.assetId,
          width: character.width,
          height: character.height,
        },
      ]
  return list.map((img) => ({
    key: img.assetId,
    src: mediaUrl(img.assetId),
    assetId: img.assetId,
    width: img.width ?? undefined,
    height: img.height ?? undefined,
  }))
}

function CharacterForm({
  character,
  actions,
  maxUploadEdge,
  tagOptions,
  kind,
  abortRef,
  pendingRef,
  onDone,
  onCancel,
}: {
  character: CharacterItem | null
  actions: CharacterActions
  maxUploadEdge: number
  tagOptions: readonly string[]
  kind: KhoKind
  abortRef: React.RefObject<AbortController | null>
  pendingRef: React.RefObject<boolean>
  onDone: () => void
  onCancel: () => void
}) {
  const router = useRouter()
  const t = khoTexts(kind).items
  const d = t.dialog
  const [photos, setPhotos] = React.useState<Photo[]>(() =>
    storedPhotos(character)
  )
  const [name, setName] = React.useState(character?.name ?? "")
  const [tags, setTags] = React.useState<string[]>(() => [
    ...(character?.tags ?? []),
  ])
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [progress, setProgress] = React.useState<{
    value: number
    done: number
    total: number
  } | null>(null)
  const [pending, setPendingState] = React.useState(false)
  const [dragging, setDragging] = React.useState(false)
  const [preparing, setPreparing] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const cameraRef = React.useRef<HTMLInputElement>(null)
  const blobUrls = React.useRef(new Set<string>())

  const setPending = (v: boolean) => {
    pendingRef.current = v
    setPendingState(v)
  }

  // revoke every blob: preview on unmount
  React.useEffect(() => {
    const urls = blobUrls.current
    return () => {
      for (const u of urls) URL.revokeObjectURL(u)
      urls.clear()
    }
  }, [])

  const room = CHARACTER_IMAGES_MAX - photos.length
  const busy = pending || preparing

  const pick = async (list: FileList | File[] | null | undefined) => {
    const picked = Array.from(list ?? [])
    if (!picked.length) return
    setError(null)
    const take = picked.slice(0, Math.max(0, room))
    if (take.length < picked.length)
      toast.warning(d.tooMany(CHARACTER_IMAGES_MAX))
    if (!take.length) return
    setPreparing(true)
    const added: Photo[] = []
    try {
      for (const raw of take) {
        let f: File = raw
        const blob = await prepareImage(raw, maxUploadEdge)
        if (blob !== raw)
          f = new File([blob], uploadFileName(raw.name, blob, "nhan-vat.jpg"), {
            type: blob.type,
          })
        const src = URL.createObjectURL(f)
        blobUrls.current.add(src)
        added.push({ key: src, src, file: f })
      }
    } finally {
      setPreparing(false)
    }
    setPhotos((cur) => [...cur, ...added].slice(0, CHARACTER_IMAGES_MAX))
    if (errors.file) setErrors(({ file: _, ...rest }) => rest)
    // a name to start from: file name without extension (users usually rename)
    const first = added[0]?.file
    if (!name.trim() && first)
      setName(
        first.name
          .replace(/\.[^.]+$/, "")
          .replace(/[_-]+/g, " ")
          .slice(0, CHARACTER_NAME_MAX)
      )
  }

  const removePhoto = (key: string) =>
    setPhotos((cur) => {
      const gone = cur.find((p) => p.key === key)
      if (gone?.file) {
        URL.revokeObjectURL(gone.src)
        blobUrls.current.delete(gone.src)
      }
      return cur.filter((p) => p.key !== key)
    })

  const makeCover = (key: string) =>
    setPhotos((cur) => {
      const p = cur.find((x) => x.key === key)
      return p ? [p, ...cur.filter((x) => x.key !== key)] : cur
    })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const next: Record<string, string> = {}
    if (!photos.length) next.file = d.imageRequired
    if (!name.trim()) next.name = tAssets.validation.nameRequired
    setErrors(next)
    if (Object.keys(next).length) return
    setPending(true)
    try {
      // upload the new photos one by one; an uploaded one keeps its asset id, so a retry does not upload it again
      const list = [...photos]
      const toUpload = list.filter((p) => !p.assetId)
      abortRef.current = new AbortController()
      let done = 0
      for (const p of toUpload) {
        setProgress({
          value: Math.round((done / toUpload.length) * 100),
          done: done + 1,
          total: toUpload.length,
        })
        const up = await uploadKhoFile(
          p.file!,
          kind,
          (pct) =>
            setProgress({
              value: Math.round(((done + pct / 100) / toUpload.length) * 100),
              done: done + 1,
              total: toUpload.length,
            }),
          abortRef.current.signal
        )
        p.assetId = up.assetId
        done++
      }
      setPhotos(list.map((p) => ({ ...p })))
      setProgress(null)
      const assetIds = list.map((p) => p.assetId!)
      const tagList = parseTags(tags.join(","))
      const res = character
        ? await actions.update({
            id: character.id,
            name: name.trim(),
            tags: tagList,
            assetIds,
          })
        : await actions.create({ assetIds, name: name.trim(), tags: tagList })
      if (!res.ok) {
        const fe = res.fieldErrors ?? {}
        setErrors(fe.assetIds ? { ...fe, file: fe.assetIds } : fe)
        return setError(res.error)
      }
      toast.success(res.message ?? (character ? t.updated : t.created))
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

  const lightboxImages = photos.map((p) => ({
    src: p.src,
    alt: name || d.image,
    width: p.width,
    height: p.height,
  }))

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{character ? d.editTitle : d.createTitle}</DialogTitle>
        <DialogDescription>
          {character ? d.editDescription : d.createDescription}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-4">
        <Field data-invalid={errors.file ? true : undefined}>
          <FieldLabel htmlFor="character-file">
            {d.image}
            {photos.length > 0 && (
              <span className="font-normal text-muted-foreground tabular-nums">
                {photos.length}/{CHARACTER_IMAGES_MAX}
              </span>
            )}
          </FieldLabel>
          {photos.length > 0 ? (
            <ul
              aria-label={d.image}
              className="grid grid-cols-3 gap-2 sm:grid-cols-4"
            >
              {photos.map((p, i) => (
                <li key={p.key} className="relative">
                  <ZoomableImage
                    images={lightboxImages}
                    index={i}
                    className="block aspect-square w-full overflow-hidden rounded-xl bg-muted"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- blob: preview or a stored photo */}
                    <img
                      src={p.src}
                      alt={`${name || d.image} ${i + 1}`}
                      className="size-full object-cover"
                    />
                  </ZoomableImage>
                  {i === 0 ? (
                    <span className="pointer-events-none glass-strong absolute bottom-1 left-1 rounded-full px-2 py-0.5 text-[11px] font-medium">
                      {d.cover}
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="glass-strong absolute bottom-1 left-1 size-8 rounded-full pointer-coarse:size-10"
                      aria-label={d.makeCover(i + 1)}
                      title={d.makeCover(i + 1)}
                      disabled={busy}
                      onClick={() => makeCover(p.key)}
                    >
                      <HugeiconsIcon
                        icon={StarIcon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="glass-strong absolute top-1 right-1 size-8 rounded-full pointer-coarse:size-10"
                    aria-label={d.removeImage(i + 1)}
                    title={d.removeImage(i + 1)}
                    disabled={busy}
                    onClick={() => removePhoto(p.key)}
                  >
                    <HugeiconsIcon
                      icon={Cancel01Icon}
                      strokeWidth={2}
                      aria-hidden
                    />
                  </Button>
                </li>
              ))}
              {room > 0 && (
                <li>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={busy}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragging(true)
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragging(false)
                      void pick(e.dataTransfer.files)
                    }}
                    className={cn(
                      "flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50",
                      dragging
                        ? "border-primary bg-primary/5"
                        : "border-border bg-muted/30"
                    )}
                  >
                    {preparing ? (
                      <Spinner aria-hidden />
                    ) : (
                      <HugeiconsIcon
                        icon={PlusSignIcon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    )}
                    {d.addMore}
                  </button>
                </li>
              )}
            </ul>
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
                void pick(e.dataTransfer.files)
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
              <p className="text-[13px] text-muted-foreground">{d.pickHint}</p>
            </div>
          )}
          {photos.length > 0 && room > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="hidden h-10 w-fit pointer-coarse:inline-flex"
              disabled={busy}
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
          )}
          <input
            ref={fileRef}
            id="character-file"
            type="file"
            accept={UPLOAD_ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              void pick(e.target.files)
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
              void pick(e.target.files)
              e.target.value = ""
            }}
          />
          <FieldDescription>
            {d.imagesHint(CHARACTER_IMAGES_MAX)}
          </FieldDescription>
          <FieldError>{errors.file}</FieldError>
        </Field>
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
          <TagPicker
            id="character-tags"
            options={tagOptions}
            value={tags}
            onChange={setTags}
            max={CHARACTER_TAGS_MAX}
            invalid={!!errors.tags}
          />
          <FieldError>{errors.tags}</FieldError>
        </Field>
      </FieldGroup>
      {progress !== null && (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <Progress value={progress.value} aria-label={tAssets.uploading} />
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {d.uploadingCount(progress.done, progress.total)} · {progress.value}
            %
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
        <Button type="submit" disabled={busy}>
          {pending && <Spinner aria-hidden />}
          {pending ? d.submitting : character ? d.submitEdit : d.submitCreate}
        </Button>
      </DialogFooter>
    </form>
  )
}
