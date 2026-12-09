// Kho (/assets?tab=characters|logos|prompts): reusable characters, logo presets and prompt templates.
// Skeleton: lists names/thumbnails; add / edit / hide come with the assets feature (admins edit, staff pick).
import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import {
  Image02Icon,
  PlusSignIcon,
  TextIcon,
  UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { EmptyState, PageHeader, ToneBadge } from "@/components/app"
import { mediaUrl } from "@/components/library/batch-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { assets as t } from "@/lib/i18n/vi/assets"
import { library as tLib } from "@/lib/i18n/vi/library"
import { requireUser } from "@/server/auth/session"
import {
  listCharacters,
  listLogoPresets,
  listPromptTemplates,
} from "@/server/services/asset-library"

import { AssetsTabs } from "./assets-tabs"
import { parseAssetTab, type AssetTab } from "./tabs"

export const metadata: Metadata = { title: t.metaTitle }

const EMPTY: Record<
  AssetTab,
  { icon: IconSvgElement; title: string; description: string; add: string }
> = {
  characters: {
    icon: UserIcon,
    title: t.characters.emptyTitle,
    description: t.characters.emptyDescription,
    add: t.characters.add,
  },
  logos: {
    icon: Image02Icon,
    title: t.logos.emptyTitle,
    description: t.logos.emptyDescription,
    add: t.logos.add,
  },
  prompts: {
    icon: TextIcon,
    title: t.prompts.emptyTitle,
    description: t.prompts.emptyDescription,
    add: t.prompts.add,
  },
}

/** The add flows are not built yet: the button is shown (layout final) but disabled. */
function AddButton({ label }: { label: string }) {
  return (
    <Button variant="brand" className="h-10 md:h-9" disabled>
      <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" aria-hidden />
      {label}
    </Button>
  )
}

function Thumb({ assetId, alt }: { assetId: string; alt: string }) {
  return (
    <div className="relative aspect-square overflow-hidden rounded-2xl bg-muted">
      <Image src={mediaUrl(assetId)} alt={alt} fill unoptimized sizes="(min-width: 1024px) 200px, 50vw" className="object-cover" />
    </div>
  )
}

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>
}) {
  const { user } = await requireUser()
  const isAdmin = user.role === "admin"
  const tab = parseAssetTab((await searchParams).tab)
  const [chars, logos, prompts] = await Promise.all([
    listCharacters(),
    listLogoPresets(),
    listPromptTemplates({ includeInactive: isAdmin }),
  ])
  const counts = {
    characters: chars.length,
    logos: logos.length,
    prompts: prompts.length,
  }
  // staff never edit logos / prompts: no add button for them on those tabs
  const canAdd = isAdmin || tab === "characters"
  const empty = EMPTY[tab]
  const isEmpty = counts[tab] === 0
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeader
        className="pb-0"
        title={t.title}
        description={t.description}
        primaryAction={canAdd && !isEmpty ? <AddButton label={empty.add} /> : undefined}
      />
      <AssetsTabs value={tab} counts={counts} />
      {isEmpty ? (
        <Card className="py-0">
          <EmptyState
            icon={empty.icon}
            title={empty.title}
            description={
              canAdd ? empty.description : `${empty.description} ${t.adminOnlyHint}`
            }
            action={
              canAdd ? (
                <AddButton label={empty.add} />
              ) : (
                <Button variant="brand" className="h-10 md:h-9" asChild>
                  <Link href="/studio">{t.goStudio}</Link>
                </Button>
              )
            }
          />
        </Card>
      ) : tab === "characters" ? (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {chars.map((c) => (
            <li key={c.id} className="flex flex-col gap-2">
              <Thumb assetId={c.assetId} alt={c.name} />
              <p className="truncate px-1 text-sm font-medium">{c.name}</p>
            </li>
          ))}
        </ul>
      ) : tab === "logos" ? (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {logos.map((l) => (
            <li key={l.id} className="flex flex-col gap-2">
              <Thumb assetId={l.assetId} alt={l.name} />
              <p className="flex items-center gap-2 px-1 text-sm font-medium">
                <span className="truncate">{l.name}</span>
                {l.isDefault && (
                  <Badge variant="outline" className="shrink-0 rounded-full">
                    {t.isDefault}
                  </Badge>
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {prompts.map((p) => (
            <li key={p.id}>
              <Card className="h-full gap-2 px-4 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{p.name}</p>
                  <Badge variant="outline" className="rounded-full">
                    {tLib.modes[p.mode]}
                  </Badge>
                  {!p.active && <ToneBadge tone="neutral">{t.inactive}</ToneBadge>}
                </div>
                {p.description && (
                  <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">
                    {p.description}
                  </p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
