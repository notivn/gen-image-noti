"use client"

// Kho tabs (Nhân vật / Logo / Prompt mẫu), kept in the URL (?tab=logos) so links and reloads land on the same tab.
import { usePathname, useRouter } from "next/navigation"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { assets as t } from "@/lib/i18n/vi/assets"

import { ASSET_TABS, type AssetTab } from "./tabs"

export function AssetsTabs({
  value,
  counts,
}: {
  value: AssetTab
  counts: Record<AssetTab, number>
}) {
  const router = useRouter()
  const pathname = usePathname()
  return (
    <Tabs
      value={value}
      onValueChange={(v) =>
        router.replace(`${pathname}?tab=${v}`, { scroll: false })
      }
    >
      {/* the active tab: brand text + a brand underline sitting on the list's bottom border (not clipped by the
          horizontal scroller), count in a tinted pill */}
      <div className="-mx-1 overflow-x-auto border-b px-1">
        <TabsList
          variant="line"
          aria-label={t.tabsLabel}
          className="h-auto gap-2 p-0 group-data-horizontal/tabs:h-auto"
        >
          {ASSET_TABS.map((tab) => (
            <TabsTrigger
              key={tab}
              value={tab}
              className="group/tab min-h-11 rounded-none px-2.5 after:rounded-full after:bg-brand-red group-data-horizontal/tabs:after:bottom-0 group-data-horizontal/tabs:after:h-[3px] data-active:font-semibold data-active:text-brand-ink dark:data-active:text-brand-ink"
            >
              {t.tabs[tab]}
              <span className="rounded-full bg-muted px-1.5 text-xs leading-5 font-medium text-muted-foreground tabular-nums group-data-active/tab:bg-brand-red/12 group-data-active/tab:text-brand-ink">
                {counts[tab]}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  )
}
