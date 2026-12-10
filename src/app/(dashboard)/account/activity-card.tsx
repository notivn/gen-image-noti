import {
  Alert02Icon,
  Clock01Icon,
  Key01Icon,
  Login01Icon,
  Logout01Icon,
  AiBrain01Icon,
  AiMagicIcon,
  Archive01Icon,
  SecurityCheckIcon,
  Settings01Icon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"

import { RelativeTime, ToneBadge } from "@/components/app"
import { Panel } from "@/components/app/panel"
import { formatIp } from "@/lib/format-ip"
import { account as tAccount } from "@/lib/i18n/vi/account"

export interface ActivityItem {
  id: string
  createdAt: string
  /** activity_log.action (e.g. "auth.login.success") */
  action: string
  status: "success" | "failure"
  ip: string | null
  device: string | null
}

/** Icon per action family so the list scans like a timeline. */
function iconFor(action: string, failure: boolean): IconSvgElement {
  if (failure) return Alert02Icon
  if (action === "auth.login.success") return Login01Icon
  if (action === "auth.logout") return Logout01Icon
  if (action.startsWith("auth.password")) return Key01Icon
  if (
    action.startsWith("auth.") ||
    action.startsWith("setup.") ||
    action.startsWith("policy.")
  )
    return SecurityCheckIcon
  if (action.startsWith("user.")) return UserMultipleIcon
  if (action.startsWith("ai_account.")) return AiBrain01Icon
  if (
    action.startsWith("batch.") ||
    action.startsWith("item.") ||
    action.startsWith("output.")
  )
    return AiMagicIcon
  if (
    action.startsWith("asset.") ||
    action.startsWith("character.") ||
    action.startsWith("logo_preset.") ||
    action.startsWith("prompt_template.")
  )
    return Archive01Icon
  if (action.startsWith("settings.") || action.startsWith("system."))
    return Settings01Icon
  return Clock01Icon
}

/**
 * "Hoạt động của tôi": last N actions as a timeline-style list (label · failure badge / device · IP / relative time).
 * A Panel (Tạo ảnh look); on xl it is the middle column, capped to the screen height with the list scrolling inside.
 */
export function ActivityCard({ items }: { items: ActivityItem[] }) {
  const t = tAccount.activity
  return (
    <Panel
      title={t.title}
      hint={t.description}
      className="xl:max-h-[calc(100dvh-var(--app-topbar-offset,0px)-9rem)]"
      bodyClassName="p-0 lg:p-0"
    >
      <div
        // keyboard users can scroll the capped list (xl)
        tabIndex={0}
        role="region"
        aria-label={t.title}
        className="min-h-0 flex-1 p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:p-5 xl:overflow-y-auto"
      >
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.empty}</p>
        ) : (
          <ol className="divide-y" data-testid="my-activity">
            {items.map((a) => {
              const failure = a.status === "failure"
              const meta = [a.device, formatIp(a.ip)]
                .filter(Boolean)
                .join(" · ")
              return (
                <li
                  key={a.id}
                  className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl",
                      failure
                        ? "bg-destructive/10 text-destructive"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    <HugeiconsIcon
                      icon={iconFor(a.action, failure)}
                      strokeWidth={1.75}
                      className="size-4"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-5 font-medium">
                      <span title={a.action}>
                        {t.actions[a.action] ?? t.unknownAction}
                      </span>
                      {failure && (
                        <ToneBadge tone="danger">{t.failure}</ToneBadge>
                      )}
                    </p>
                    {meta && (
                      <p className="text-[13px] leading-5 break-words text-muted-foreground">
                        {meta}
                      </p>
                    )}
                  </div>
                  <RelativeTime
                    value={a.createdAt}
                    className="mt-0.5 shrink-0 text-[13px] text-muted-foreground"
                  />
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </Panel>
  )
}
