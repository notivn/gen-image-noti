"use client"

// Prompt template picker: horizontally scrolling cards on phones, a grid on wider screens (product.md §4.1). Each
// card shows name, one-line description, variation count / default count and the preview image if the admin set one;
// "Xem prompt" opens the (read-only) template: Vietnamese description and the variation list first, the full English
// prompt collapsed below.
import * as React from "react"
import {
  ArrowDown01Icon,
  Tick02Icon,
  ViewIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { ZoomableImage } from "@/components/media"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { studio } from "@/lib/i18n/vi/studio"
import type { StudioTemplate } from "@/server/generation/studio-data"

const t = studio.templates

export function TemplatePicker({
  templates,
  value,
  onChange,
  allowNone,
  invalid,
  describedBy,
}: {
  templates: StudioTemplate[]
  value: string | null
  onChange: (id: string | null) => void
  /** compose: "Không dùng mẫu" card */
  allowNone?: boolean
  invalid?: boolean
  describedBy?: string
}) {
  const [viewing, setViewing] = React.useState<StudioTemplate | null>(null)
  const options: (StudioTemplate | null)[] = allowNone
    ? [null, ...templates]
    : templates

  return (
    <>
      <div
        role="radiogroup"
        aria-label={studio.sections.template}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-3"
      >
        {options.map((tpl) => {
          const id = tpl?.id ?? null
          const selected = value === id
          return (
            <div
              key={id ?? "none"}
              className={cn(
                "relative flex w-60 shrink-0 snap-start flex-col overflow-hidden rounded-2xl bg-card ring-1 transition-shadow sm:w-auto",
                selected
                  ? "ring-2 ring-brand-red/70"
                  : "ring-foreground/10 hover:ring-foreground/20"
              )}
            >
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChange(id)}
                className="flex min-h-24 flex-1 flex-col gap-1.5 p-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="text-sm leading-5 font-semibold">
                    {tpl ? tpl.name : t.none}
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full ring-1",
                      selected
                        ? "bg-linear-135 from-primary-from to-primary-to text-white ring-transparent"
                        : "ring-border"
                    )}
                  >
                    {selected && (
                      <HugeiconsIcon
                        icon={Tick02Icon}
                        strokeWidth={3}
                        className="size-3"
                      />
                    )}
                  </span>
                </span>
                {tpl?.description && (
                  <span className="line-clamp-2 text-[13px] text-muted-foreground">
                    {tpl.description}
                  </span>
                )}
                {tpl && (
                  <span className="mt-auto flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="secondary" className="tabular-nums">
                      {t.variations(tpl.variationCount)}
                    </Badge>
                    <Badge variant="outline" className="tabular-nums">
                      {t.defaultCount(tpl.defaultCount)}
                    </Badge>
                    {!tpl.active && (
                      <Badge variant="outline">{t.inactive}</Badge>
                    )}
                  </span>
                )}
              </button>
              {tpl && (
                <div className="flex items-center gap-2 border-t px-3 py-1.5">
                  {tpl.previewAssetId && (
                    <ZoomableImage
                      images={[
                        {
                          src: `/api/media/${tpl.previewAssetId}`,
                          alt: t.previewAlt(tpl.name),
                        },
                      ]}
                      className="size-10 shrink-0 overflow-hidden rounded-lg"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
                      <img
                        src={`/api/media/${tpl.previewAssetId}`}
                        alt={t.previewAlt(tpl.name)}
                        loading="lazy"
                        className="size-10 object-cover"
                      />
                    </ZoomableImage>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto pointer-coarse:h-10"
                    onClick={() => setViewing(tpl)}
                  >
                    <HugeiconsIcon
                      icon={ViewIcon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                    />
                    {t.viewPrompt}
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="sm:max-w-lg">
          {viewing && (
            <>
              <DialogHeader>
                <DialogTitle>{t.promptDialogTitle(viewing.name)}</DialogTitle>
                {viewing.description && (
                  <DialogDescription>{viewing.description}</DialogDescription>
                )}
              </DialogHeader>
              {viewing.previewAssetId && (
                <ZoomableImage
                  images={[
                    {
                      src: `/api/media/${viewing.previewAssetId}`,
                      alt: t.previewAlt(viewing.name),
                    },
                  ]}
                  className="overflow-hidden rounded-xl"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
                  <img
                    src={`/api/media/${viewing.previewAssetId}`}
                    alt={t.previewAlt(viewing.name)}
                    className="max-h-56 w-full object-cover"
                  />
                </ZoomableImage>
              )}
              <div className="-mx-1 flex max-h-[55dvh] flex-col gap-4 overflow-y-auto px-1">
                <section className="flex flex-col gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">
                      {t.promptVariationsTitle}{" "}
                      <span className="font-normal text-muted-foreground tabular-nums">
                        ({viewing.variationCount})
                      </span>
                    </h3>
                    <p className="text-[13px] text-muted-foreground">
                      {viewing.variationCount > 0
                        ? t.promptVariationsHint
                        : t.promptNoVariations}
                    </p>
                  </div>
                  {viewing.variations.length > 0 && (
                    <ol className="flex list-decimal flex-col gap-1.5 rounded-xl bg-muted/60 py-3 pr-3 pl-8 text-[13px] leading-5 marker:text-muted-foreground marker:tabular-nums">
                      {viewing.variations.map((v, i) => (
                        <li key={i} lang="en">
                          {v}
                        </li>
                      ))}
                    </ol>
                  )}
                  <p className="text-[13px] text-muted-foreground">
                    {t.defaultCount(viewing.defaultCount)}
                  </p>
                </section>
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="group w-full justify-between pointer-coarse:h-10"
                    >
                      {t.promptFull}
                      <HugeiconsIcon
                        icon={ArrowDown01Icon}
                        strokeWidth={2}
                        aria-hidden
                        className="transition-transform group-data-[state=open]:rotate-180"
                      />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <pre
                      lang="en"
                      className="mt-2 rounded-xl bg-muted p-3 font-mono text-[13px] leading-5 whitespace-pre-wrap"
                    >
                      {viewing.body}
                    </pre>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
