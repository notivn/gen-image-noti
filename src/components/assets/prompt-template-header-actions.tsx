"use client"

// Header actions of the prompt template editor: "Chạy thử 1 ảnh" (studio pre-filled with count=1) and a "Thêm" menu
// with duplicate / delete (delete archives a template that batches used).
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Copy01Icon,
  Delete02Icon,
  MoreVerticalIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"

import { PROMPTS_HREF, promptHref } from "./prompt-routes"
import { StarButton, studioHref } from "./prompt-template-list"
import type { PromptTemplateActions } from "./types"

const t = tAssets.prompts

/** Star toggle next to the editor title: the signed-in user's own star (optimistic). */
export function PromptTemplateStarToggle({
  template,
  starred: initial,
  actions,
}: {
  template: { id: string; name: string }
  starred: boolean
  actions: Pick<PromptTemplateActions, "setStar">
}) {
  // local truth after the first toggle (the page keys this by template id, so another template starts fresh)
  const [starred, setStarred] = React.useState(initial)

  async function toggle(next: boolean) {
    setStarred(next)
    const res = await actions
      .setStar({ id: template.id, starred: next })
      .catch(() => null)
    if (!res || !res.ok) {
      setStarred(!next)
      toast.error(res && !res.ok ? res.error : t.starFailed)
      return
    }
    toast.success(next ? t.starOn : t.starOff)
  }

  return (
    <StarButton
      name={template.name}
      starred={starred}
      onToggle={(next) => void toggle(next)}
      className="-my-1"
    />
  )
}

export function PromptTemplateHeaderActions({
  template,
  actions,
}: {
  template: { id: string; name: string; mode: "feedback" | "compose" }
  actions: PromptTemplateActions
}) {
  const router = useRouter()
  const [confirm, setConfirm] = React.useState(false)

  async function duplicate() {
    const res = await actions.duplicate({ id: template.id }).catch(() => null)
    if (!res) return toast.error(common.networkError)
    if (!res.ok) return toast.error(res.error)
    toast.success(res.message ?? t.duplicated)
    router.push(promptHref(res.data.id))
  }

  async function remove() {
    const res = await actions.remove({ id: template.id }).catch(() => null)
    if (!res) {
      toast.error(common.networkError)
      return false
    }
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    toast.success(res.message ?? t.deleted)
    if (res.data.result === "deleted") router.replace(PROMPTS_HREF)
    else router.refresh()
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        className="h-10 flex-1 sm:h-9 sm:flex-none"
        asChild
      >
        <Link href={studioHref(template, 1)}>
          <HugeiconsIcon
            icon={PlayIcon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          {t.tryOne}
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className="size-10 sm:size-9"
            aria-label={tAssets.actionsFor(template.name)}
          >
            <HugeiconsIcon
              icon={MoreVerticalIcon}
              strokeWidth={2}
              aria-hidden
            />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onSelect={() => void duplicate()}>
            <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden />
            {t.duplicate}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setConfirm(true)}
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden />
            {t.delete}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t.deleteTitle(template.name)}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        destructive
        onConfirm={remove}
      />
    </div>
  )
}
