// Amber notice at the top of an "add connection" dialog when its gateway is off or down: the form stays usable (the
// owner wants ChatGPT / Gemini always offered), the server returns the real error if saving fails.
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Alert, AlertDescription } from "@/components/ui/alert"

export function GatewayWarning({ text }: { text: string }) {
  return (
    <Alert className="border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
      <AlertDescription className="text-current">{text}</AlertDescription>
    </Alert>
  )
}
