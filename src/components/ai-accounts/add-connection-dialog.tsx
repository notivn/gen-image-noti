"use client"

// "Thêm kết nối": the page's single brand button. Opens a small chooser (ChatGPT / Gemini, each a full-width 56px+
// tile with a plain hint; never disabled: when its gateway is off or down the tile shows a warning and the add dialog
// repeats it with what to do), then the matching add dialog:
// ChatGPT (OpenAI login or access token) or Gemini (pasted cookies). Any number of connections can be added; the
// worker moves an image to another ready connection when one fails or runs out (scheduler failover).
import * as React from "react"
import {
  Alert02Icon,
  ArrowRight01Icon,
  ChatGptIcon,
  GoogleGeminiIcon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

import { AddChatgptDialog } from "./add-chatgpt-dialog"
import { addAvailability } from "./availability"
import { AddGeminiDialog } from "./gemini-cookie-dialog"
import type { AiAccountActions, AiAccountsViewData } from "./types"

type Which = "choose" | "chatgpt" | "gemini" | null

function ChoiceTile({
  icon,
  title,
  hint,
  warning,
  onSelect,
}: {
  icon: IconSvgElement
  title: string
  hint: string
  warning: string | null
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/30"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
        <HugeiconsIcon icon={icon} strokeWidth={2} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm leading-5 font-semibold">{title}</span>
        <span className="text-[13px] leading-5 text-muted-foreground">
          {hint}
        </span>
        {warning && (
          <span className="mt-0.5 flex items-start gap-1 text-[13px] leading-5 text-amber-700 dark:text-amber-400">
            <HugeiconsIcon
              icon={Alert02Icon}
              strokeWidth={2}
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden
            />
            {warning}
          </span>
        )}
      </span>
      <HugeiconsIcon
        icon={ArrowRight01Icon}
        strokeWidth={2}
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </button>
  )
}

export function AddConnectionDialog({
  data,
  actions,
  className,
}: {
  data: AiAccountsViewData
  actions: AiAccountActions
  className?: string
}) {
  const [which, setWhich] = React.useState<Which>(null)
  const avail = addAvailability(data)
  const close = (o: boolean) => !o && setWhich(null)

  return (
    <>
      <Button
        variant="brand"
        className={className ?? "h-10 md:h-9"}
        onClick={() => setWhich("choose")}
      >
        <HugeiconsIcon
          icon={PlusSignIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {t.connect.button}
      </Button>

      <Dialog open={which === "choose"} onOpenChange={close}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.connect.title}</DialogTitle>
            <DialogDescription>{t.connect.description}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <ChoiceTile
              icon={ChatGptIcon}
              title={t.connect.chatgpt}
              hint={t.connect.chatgptHint}
              warning={avail.chatgpt}
              onSelect={() => setWhich("chatgpt")}
            />
            <ChoiceTile
              icon={GoogleGeminiIcon}
              title={t.connect.gemini}
              hint={t.connect.geminiHint}
              warning={avail.gemini}
              onSelect={() => setWhich("gemini")}
            />
          </div>
        </DialogContent>
      </Dialog>

      <AddChatgptDialog
        open={which === "chatgpt"}
        onOpenChange={close}
        actions={actions}
        actorTwoFactor={data.actorTwoFactor}
        fake={data.fake}
        warning={
          avail.chatgpt === null
            ? null
            : !data.chatgpt.configured
              ? t.connect.warnOff("ChatGPT", "chatgpt")
              : t.connect.warnDown("ChatGPT")
        }
      />
      <AddGeminiDialog
        open={which === "gemini"}
        onOpenChange={close}
        action={actions.addGemini}
        actorTwoFactor={data.actorTwoFactor}
        warning={
          avail.gemini === null
            ? null
            : !data.gemini.configured || !data.gemini.adminConfigured
              ? t.connect.warnOff("Gemini", "gemini")
              : t.connect.warnDown("Gemini")
        }
      />
    </>
  )
}
