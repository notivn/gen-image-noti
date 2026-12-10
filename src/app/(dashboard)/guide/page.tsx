// Hướng dẫn (/guide): how to use the app, in the recommended order (owner 2026-12-10): 1 sample character first (same
// face and body in every image), 2 background photo when the scene must match, 3 prompt templates + stars, 4 Tạo ảnh,
// 5 Thư viện, 6 logo; then an admin-only section and the FAQ. Each step shows its live state from the database.
// Layout (Tạo ảnh look): the steps column + a sticky progress inspector on lg+ whose footer holds the page's one brand
// button (the next recommended step). Phones: the progress card on top, the steps below, the brand bar stuck to the
// bottom above the bottom nav.
import type { Metadata } from "next"
import Link from "next/link"
import {
  AiMagicIcon,
  Alert02Icon,
  UserSquareIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Inspector, PageHeader } from "@/components/app"
import {
  GuideAdminPanel,
  GuideFaqPanel,
  GuideProgressList,
  GuideStepPanel,
} from "@/components/guide/guide-sections"
import { guideSteps, nextGuideStep } from "@/components/guide/guide-steps"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { guide as t } from "@/lib/i18n/vi/guide"
import { requireUser } from "@/server/auth/session"
import { guideProgress } from "@/server/services/guide-progress"

export const metadata: Metadata = { title: t.metaTitle }

export default async function GuidePage() {
  const { user } = await requireUser()
  const isAdmin = user.role === "admin"
  const progress = await guideProgress(user)
  const steps = guideSteps({ isAdmin, ...progress })
  const next = nextGuideStep(steps)
  const brand = next
    ? { href: next.href, label: t.brand[next.key] ?? t.brand.done }
    : { href: "/studio", label: t.brand.done }

  return (
    <div className="flex w-full flex-col gap-4 md:gap-5">
      <PageHeader
        className="pb-0"
        title={t.title}
        description={t.description}
      />

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 2xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          {steps.map((step) => (
            <GuideStepPanel
              key={step.key}
              step={step}
              isNext={next?.key === step.key}
              isAdmin={isAdmin}
            />
          ))}
          {isAdmin && <GuideAdminPanel />}
          <GuideFaqPanel />
        </div>

        {/* after the steps in the DOM so the phone bar sticks to the bottom for the whole page; the card itself is
            moved to the top on phones */}
        <Inspector
          label={t.progress.label}
          title={t.progress.title}
          hint={t.progress.hint}
          cardClassName="max-lg:-order-1"
          bar={
            <Button variant="brand" className="h-10 w-full" asChild>
              <Link href={brand.href}>
                <HugeiconsIcon
                  icon={
                    next?.key === "character" ? UserSquareIcon : AiMagicIcon
                  }
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {brand.label}
              </Link>
            </Button>
          }
        >
          {progress.aiAccounts === 0 && (
            <Alert className="rounded-xl">
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
              <AlertDescription className="flex flex-col items-start gap-2">
                <p>{isAdmin ? t.noAiAccountAdmin : t.noAiAccountStaff}</p>
                {isAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-10 md:h-8"
                    asChild
                  >
                    <Link href="/settings/ai-accounts">{t.addAiAccount}</Link>
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          <GuideProgressList steps={steps} next={next} isAdmin={isAdmin} />
        </Inspector>
      </div>
    </div>
  )
}
