// Kho (/assets?tab=characters|logos|prompts): reusable characters, logo presets and prompt templates.
// Admins manage everything; staff add characters (open-questions.md #4) and read / use logos and prompt templates.
// The page's ONE brand button is the "add" action of the open tab (or the empty state's action).
import type { Metadata } from "next"
import Link from "next/link"
import {
  Image02Icon,
  PlusSignIcon,
  TextIcon,
  UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { EmptyState, PageHeader } from "@/components/app"
import {
  AddCharacterButton,
  CharacterGrid,
} from "@/components/assets/character-grid"
import { LogoPresetList } from "@/components/assets/logo-preset-list"
import { PromptTemplateList } from "@/components/assets/prompt-template-list"
import type { CharacterActions } from "@/components/assets/types"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { assets as t } from "@/lib/i18n/vi/assets"
import {
  createCharacterAction,
  deleteCharacterAction,
  updateCharacterAction,
} from "@/server/actions/assets"
import { requireUser } from "@/server/auth/session"
import { ensurePromptTemplatesSeeded } from "@/server/seed/prompt-templates"
import { listCharacterItems } from "@/server/services/characters"
import { listLogoPresetItems } from "@/server/services/logo-presets"
import { listPromptTemplateItems } from "@/server/services/prompt-templates"
import { getSetting } from "@/server/settings/app-settings"

import { AssetsTabs } from "./assets-tabs"
import { logoPresetActions } from "./logos/logo-actions"
import { promptTemplateActions } from "./prompts/template-actions"
import { parseAssetTab, type AssetTab } from "./tabs"

export const metadata: Metadata = { title: t.metaTitle }

const characterActions: CharacterActions = {
  create: createCharacterAction,
  update: updateCharacterAction,
  remove: deleteCharacterAction,
}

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

const ADD_HREF: Record<Exclude<AssetTab, "characters">, string> = {
  logos: "/assets/logos/new",
  prompts: "/assets/prompts/new",
}

/** The tab's add action as THE brand button of the page. */
function AddButton({
  tab,
  maxUploadEdge,
}: {
  tab: AssetTab
  maxUploadEdge: number
}) {
  if (tab === "characters")
    return (
      <AddCharacterButton
        actions={characterActions}
        maxUploadEdge={maxUploadEdge}
      />
    )
  return (
    <Button variant="brand" className="h-10 md:h-9" asChild>
      <Link href={ADD_HREF[tab]}>
        <HugeiconsIcon
          icon={PlusSignIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {EMPTY[tab].add}
      </Link>
    </Button>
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
  // first visit of a fresh install: starter prompt templates (idempotent, no-op once anything exists)
  await ensurePromptTemplatesSeeded()
  const [chars, logos, prompts, imageSettings] = await Promise.all([
    listCharacterItems(),
    listLogoPresetItems(),
    listPromptTemplateItems({ includeInactive: isAdmin }),
    getSetting("image_processing"),
  ])
  const addButton = (
    <AddButton tab={tab} maxUploadEdge={imageSettings.maxUploadEdge} />
  )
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
        primaryAction={canAdd && !isEmpty ? addButton : undefined}
      />
      <AssetsTabs value={tab} counts={counts}>
        {isEmpty ? (
          <Card className="py-0">
            <EmptyState
              icon={empty.icon}
              title={empty.title}
              description={
                canAdd
                  ? empty.description
                  : `${empty.description} ${t.adminOnlyHint}`
              }
              action={
                canAdd ? (
                  addButton
                ) : (
                  <Button variant="brand" className="h-10 md:h-9" asChild>
                    <Link href="/studio">{t.goStudio}</Link>
                  </Button>
                )
              }
            />
          </Card>
        ) : tab === "characters" ? (
          <CharacterGrid
            characters={chars}
            viewer={{ id: user.id, role: user.role }}
            actions={characterActions}
          />
        ) : tab === "logos" ? (
          <LogoPresetList
            presets={logos}
            isAdmin={isAdmin}
            actions={isAdmin ? logoPresetActions : undefined}
          />
        ) : (
          <PromptTemplateList
            templates={prompts}
            isAdmin={isAdmin}
            actions={isAdmin ? promptTemplateActions : undefined}
          />
        )}
      </AssetsTabs>
    </div>
  )
}
