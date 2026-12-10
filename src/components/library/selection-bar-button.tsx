// One action of a sticky selection bar (images of a batch, batches on /library): icon over label on phones (56 px
// tall), icon + label on one line from sm.
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"

export function SelectionBarButton({
  icon,
  label,
  onClick,
  disabled,
  destructive,
}: {
  icon: IconSvgElement
  label: string
  onClick: () => void
  disabled?: boolean
  destructive?: boolean
}) {
  return (
    <Button
      // delete is not the main action of the bar: quiet red text, no filled red button
      variant="ghost"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "h-14 flex-col gap-1 rounded-2xl px-2 text-xs sm:h-9 sm:flex-row sm:gap-1.5 sm:rounded-4xl sm:px-3 sm:text-sm",
        destructive &&
          "text-destructive hover:bg-destructive/10 hover:text-destructive"
      )}
    >
      <HugeiconsIcon
        icon={icon}
        strokeWidth={2}
        className="size-5 sm:size-4"
        aria-hidden
      />
      {label}
    </Button>
  )
}
