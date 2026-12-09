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
      <div className="-mx-1 overflow-x-auto px-1">
        <TabsList variant="line" aria-label={t.tabsLabel}>
          {ASSET_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab} className="min-h-10">
              {t.tabs[tab]}
              <span className="text-[13px] text-muted-foreground tabular-nums">
                {counts[tab]}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  )
}
