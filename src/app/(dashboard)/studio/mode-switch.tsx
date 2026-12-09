"use client"

// Studio mode switch (Feedback từ ảnh gốc / Ghép UGC), kept in the URL (?mode=compose) so it survives reloads.
import { usePathname, useRouter } from "next/navigation"

import { SegmentedControl } from "@/components/app"
import { studio as t } from "@/lib/i18n/vi/studio"

export type StudioMode = "feedback" | "compose"

export function ModeSwitch({ value }: { value: StudioMode }) {
  const router = useRouter()
  const pathname = usePathname()
  return (
    <SegmentedControl<StudioMode>
      ariaLabel={t.modes.label}
      value={value}
      fill="mobile"
      onValueChange={(v) =>
        router.replace(v === "feedback" ? pathname : `${pathname}?mode=${v}`, {
          scroll: false,
        })
      }
      options={[
        { value: "feedback", label: t.modes.feedback },
        { value: "compose", label: t.modes.compose },
      ]}
    />
  )
}
