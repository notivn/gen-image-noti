"use client"

// Studio mode switch (Feedback từ ảnh gốc / Ghép UGC), kept in the URL (?mode=compose) so it survives reloads. Other
// query params (?from=, ?template=...) are kept so the form is not rebuilt; the switch shows a spinner while the
// server renders the new mode.
import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { SegmentedControl } from "@/components/app"
import { Spinner } from "@/components/ui/spinner"
import { studio as t } from "@/lib/i18n/vi/studio"

export type StudioMode = "feedback" | "compose"

export function ModeSwitch({ value }: { value: StudioMode }) {
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()
  const [pending, startTransition] = React.useTransition()
  const [optimistic, setOptimistic] = React.useOptimistic(value)

  function change(v: StudioMode) {
    const params = new URLSearchParams(search.toString())
    if (v === "feedback") params.delete("mode")
    else params.set("mode", v)
    const qs = params.toString()
    startTransition(() => {
      setOptimistic(v)
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    })
  }

  const label = (v: StudioMode, text: string) => (
    <span className="inline-flex items-center gap-1.5">
      {pending && optimistic === v && (
        <Spinner aria-label={t.modes.switching} className="size-3.5" />
      )}
      {text}
    </span>
  )

  return (
    <SegmentedControl<StudioMode>
      ariaLabel={t.modes.label}
      value={optimistic}
      fill="mobile"
      // the page column stretches its children: hug the two segments from sm up
      className="self-start max-sm:self-stretch"
      onValueChange={change}
      options={[
        { value: "feedback", label: label("feedback", t.modes.feedback) },
        { value: "compose", label: label("compose", t.modes.compose) },
      ]}
    />
  )
}
