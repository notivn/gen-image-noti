"use client"

// Logo preset picker ("Không chèn logo" or a preset of the Kho; the default preset is preselected by the form).
// Position / opacity come from the preset (staff cannot change them, product.md §2). The logo itself is zoomable.
import Link from "next/link"

import { ZoomableImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { studio } from "@/lib/i18n/vi/studio"
import type { StudioLogo } from "@/server/generation/studio-data"

const t = studio.logo
const NONE = "none"

export function LogoPicker({
  id,
  logos,
  value,
  onChange,
  isAdmin,
}: {
  id: string
  logos: StudioLogo[]
  value: string | null
  onChange: (id: string | null) => void
  isAdmin: boolean
}) {
  const current = logos.find((l) => l.id === value) ?? null
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:12px_12px] ring-1 ring-foreground/10">
        {current ? (
          <ZoomableImage
            images={[
              {
                src: `/api/media/${current.assetId}`,
                alt: t.alt(current.name),
              },
            ]}
            className="flex size-12 items-center justify-center"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
            <img
              src={`/api/media/${current.assetId}`}
              alt={t.alt(current.name)}
              className="max-h-10 max-w-10 object-contain"
            />
          </ZoomableImage>
        ) : null}
      </div>
      <Select
        value={value ?? NONE}
        onValueChange={(v) => onChange(v === NONE ? null : v)}
      >
        <SelectTrigger id={id} className="w-full min-w-0 flex-1 sm:max-w-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          <SelectItem value={NONE}>{t.none}</SelectItem>
          {logos.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              {l.name}
              {l.isDefault ? ` (${t.default})` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {isAdmin && (
        <Button
          asChild
          variant="link"
          size="sm"
          className="h-10 px-1 sm:h-auto"
        >
          <Link href="/assets?tab=logos">{t.manage}</Link>
        </Button>
      )}
    </div>
  )
}
