"use client"

// "Xoá" in the header of the logo preset editor (confirm, then back to the Kho -> Logo tab).
import { useRouter } from "next/navigation"
import { Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/app"
import { Button } from "@/components/ui/button"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"

import type { LogoPresetActions } from "./types"

const t = tAssets.logos

export function LogoPresetDeleteButton({
  preset,
  remove,
}: {
  preset: { id: string; name: string }
  remove: LogoPresetActions["remove"]
}) {
  const router = useRouter()
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className="h-10 text-destructive sm:h-9">
          <HugeiconsIcon
            icon={Delete02Icon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          {t.delete}
        </Button>
      }
      title={t.deleteTitle(preset.name)}
      description={t.deleteDescription}
      confirmLabel={t.delete}
      destructive
      onConfirm={async () => {
        const res = await remove({ id: preset.id }).catch(() => null)
        if (!res) {
          toast.error(common.networkError)
          return false
        }
        if (!res.ok) {
          toast.error(res.error)
          return false
        }
        toast.success(res.message ?? t.deleted)
        router.replace("/assets?tab=logos")
        router.refresh()
      }}
    />
  )
}
