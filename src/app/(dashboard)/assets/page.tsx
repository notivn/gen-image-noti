// Kho (/assets?tab=characters|backgrounds|logos): reusable characters, backgrounds and logo presets. Admins manage
// everything; staff add characters and backgrounds (open-questions.md #4) and read / use logos. Prompt templates live
// under Quản trị → Prompt mẫu (/settings/prompts): the old ?tab=prompts link redirects there (staff: Kho).
// The page's ONE brand button is the "add" action of the open tab (or the empty state's action).
import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  Image02Icon,
  Image01Icon,
  PlusSignIcon,
  UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"

import { EmptyState, PageHeader } from "@/components/app"
import {
  AddCharacterButton,
  CharacterGrid,
} from "@/components/assets/character-grid"
import { KHO_PAGE_CLASS, KhoLayout } from "@/components/assets/kho-layout"
import { LogoPresetList } from "@/components/assets/logo-preset-list"
import type { CharacterActions } from "@/components/assets/types"
import { Button } from "@/components/ui/button"
import { assets as t } from "@/lib/i18n/vi/assets"
import {
  createBackgroundAction,
  createBackgroundTagsAction,
  createCharacterAction,
  createCharacterTagsAction,
  deleteBackgroundAction,
  deleteBackgroundTagAction,
  deleteCharacterAction,
  deleteCharacterTagAction,
  renameBackgroundTagAction,
  renameCharacterTagAction,
  updateBackgroundAction,
  updateCharacterAction,
} from "@/server/actions/assets"
import { requireUser } from "@/server/auth/session"
import { listBackgroundTags } from "@/server/services/background-tags"
import { listBackgroundItems } from "@/server/services/backgrounds"
import { listCharacterTags } from "@/server/services/character-tags"
import { listCharacterItems } from "@/server/services/characters"
import { listLogoPresetItems } from "@/server/services/logo-presets"
import { getSetting } from "@/server/settings/app-settings"

import { AssetsTabs } from "./assets-tabs"
import { logoPresetActions } from "./logos/logo-actions"
import { parseAssetTab, type AssetTab } from "./tabs"

export const metadata: Metadata = { title: t.metaTitle }

const characterActions: CharacterActions = {
  create: createCharacterAction,
  update: updateCharacterAction,
  remove: deleteCharacterAction,
  createTags: createCharacterTagsAction,
  renameTag: renameCharacterTagAction,
  removeTag: deleteCharacterTagAction,
}

const backgroundActions: CharacterActions = {
  create: createBackgroundAction,
  update: updateBackgroundAction,
  remove: deleteBackgroundAction,
  createTags: createBackgroundTagsAction,
  renameTag: renameBackgroundTagAction,
  removeTag: deleteBackgroundTagAction,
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
  backgrounds: {
    icon: Image01Icon,
    title: t.backgrounds.emptyTitle,
    description: t.backgrounds.emptyDescription,
    add: t.backgrounds.add,
  },
  logos: {
    icon: Image02Icon,
    title: t.logos.emptyTitle,
    description: t.logos.emptyDescription,
    add: t.logos.add,
  },
}

const ADD_HREF: Record<
  Exclude<AssetTab, "characters" | "backgrounds">,
  string
> = {
  logos: "/assets/logos/new",
}

/** The tab's add action as THE brand button of the page. */
function AddButton({
  tab,
  maxUploadEdge,
  tagOptions,
}: {
  tab: AssetTab
  maxUploadEdge: number
  tagOptions: string[]
}) {
  if (tab === "characters" || tab === "backgrounds")
    return (
      <AddCharacterButton
        kind={tab === "backgrounds" ? "background" : "character"}
        actions={tab === "backgrounds" ? backgroundActions : characterActions}
        maxUploadEdge={maxUploadEdge}
        tagOptions={tagOptions}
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
  const rawTab = (await searchParams).tab
  // old link of the removed "Prompt mẫu" tab (bookmarks, docs)
  if (rawTab === "prompts") redirect(isAdmin ? "/settings/prompts" : "/assets")
  const tab = parseAssetTab(rawTab)
  const [chars, charTags, bgs, bgTags, logos, imageSettings] =
    await Promise.all([
      listCharacterItems(),
      listCharacterTags(),
      listBackgroundItems(),
      listBackgroundTags(),
      listLogoPresetItems(),
      getSetting("image_processing"),
    ])
  const addButton = (
    <AddButton
      tab={tab}
      maxUploadEdge={imageSettings.maxUploadEdge}
      tagOptions={(tab === "backgrounds" ? bgTags : charTags).map(
        (x) => x.name
      )}
    />
  )
  const counts = {
    characters: chars.length,
    backgrounds: bgs.length,
    logos: logos.length,
  }
  // staff never edit logos: no add button for them on that tab
  const canAdd = isAdmin || tab === "characters" || tab === "backgrounds"
  const empty = EMPTY[tab]
  const isEmpty = counts[tab] === 0
  return (
    // md+: fills the screen height; xl+: one viewport tall, the list scrolls inside the workspace (KHO_PAGE_CLASS)
    <div className={cn(KHO_PAGE_CLASS, "gap-4")}>
      <PageHeader
        className="pb-0"
        title={t.title}
        description={t.description}
        primaryAction={canAdd && !isEmpty ? addButton : undefined}
      />
      <AssetsTabs value={tab} counts={counts}>
        {isEmpty ? (
          <KhoLayout
            title={t.tabs[tab]}
            // phones: the empty state in a card (the workspace has no frame there); md+: centred in the surface
            bodyClassName="justify-center max-md:rounded-2xl max-md:bg-card max-md:ring-1 max-md:ring-foreground/10"
          >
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
          </KhoLayout>
        ) : tab === "characters" ? (
          <CharacterGrid
            characters={chars}
            tags={charTags}
            viewer={{ id: user.id, role: user.role }}
            actions={characterActions}
            maxUploadEdge={imageSettings.maxUploadEdge}
          />
        ) : tab === "backgrounds" ? (
          <CharacterGrid
            kind="background"
            characters={bgs}
            tags={bgTags}
            viewer={{ id: user.id, role: user.role }}
            actions={backgroundActions}
            maxUploadEdge={imageSettings.maxUploadEdge}
          />
        ) : (
          <LogoPresetList
            presets={logos}
            isAdmin={isAdmin}
            actions={isAdmin ? logoPresetActions : undefined}
          />
        )}
      </AssetsTabs>
    </div>
  )
}
