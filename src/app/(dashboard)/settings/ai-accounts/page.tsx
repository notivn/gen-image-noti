// Tài khoản AI (/settings/ai-accounts, admin): one card per ChatGPT / Gemini account (product.md §4.8).
// Skeleton: lists the accounts stored in the app; add / reconnect / check come with the gateway feature.
import type { Metadata } from "next"
import { AiBrain01Icon, PlusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { EmptyState, PageHeader, StatusBadge, ToneBadge } from "@/components/app"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { settings } from "@/lib/i18n/vi/settings"
import { requireAdmin } from "@/server/auth/session"
import { listAiAccounts } from "@/server/services/ai-accounts"

const t = settings.aiAccounts

export const metadata: Metadata = { title: t.metaTitle }

/** The add flow is not built yet: the button is shown (layout final) but disabled. */
function AddButton() {
  return (
    <Button variant="brand" className="h-10 md:h-9" disabled>
      <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" aria-hidden />
      {t.add}
    </Button>
  )
}

export default async function AiAccountsPage() {
  await requireAdmin()
  const accounts = await listAiAccounts()
  const empty = accounts.length === 0
  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={t.title}
        description={t.description}
        primaryAction={empty ? undefined : <AddButton />}
      />
      {empty ? (
        <Card className="py-0">
          <EmptyState
            icon={AiBrain01Icon}
            title={t.emptyTitle}
            description={t.emptyDescription}
            action={<AddButton />}
          />
        </Card>
      ) : (
        <ul aria-label={t.listLabel} className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {accounts.map((a) => (
            <li key={a.id}>
              <Card className="h-full gap-2 px-4 py-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm leading-5 font-medium">{a.label}</p>
                    <p className="truncate text-[13px] leading-5 text-muted-foreground">
                      {t.providers[a.provider]}
                      {a.emailHint && ` · ${a.emailHint}`}
                      {a.planHint && ` · ${a.planHint}`}
                    </p>
                  </div>
                  {a.enabled ? (
                    <StatusBadge kind="aiAccount" status={a.status} className="shrink-0" />
                  ) : (
                    <ToneBadge tone="neutral" className="shrink-0">
                      {t.disabled}
                    </ToneBadge>
                  )}
                </div>
                <p className="text-[13px] leading-5 text-muted-foreground tabular-nums">
                  {t.imagesToday(a.imagesToday)}
                </p>
                {a.lastError && (
                  <p className="line-clamp-2 text-[13px] leading-5 text-destructive">{a.lastError}</p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
