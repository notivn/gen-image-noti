import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { Button } from "@/components/ui/button"
import { auth as tAuth } from "@/lib/i18n/vi/auth"
import { common } from "@/lib/i18n/vi/common"
import { beginTwoFactorSetupAction } from "@/server/actions/account"
import { signOutAction } from "@/server/actions/auth"
import {
  readTwoFactorPolicy,
  twoFactorRequiredFor,
} from "@/server/auth/two-factor-policy"
import { requireUser, ROUTES } from "@/server/auth/session"

import { AuthCard } from "../../auth-card"
import { EnableTwoFactorFlow } from "./enable-two-factor-flow"

export const metadata: Metadata = { title: tAuth.enable2fa.metaTitle }

/**
 * Optional by default (12 §1, owner decision 2026-10-31); forced only when the 2FA policy requires it for this user
 * (Cài đặt → Bảo mật: "Bắt buộc … cho quản trị viên" / "… cho mọi người"). GEN-IMAGE: no onboarding wizard.
 */
export default async function EnableTwoFactorPage() {
  const { user } = await requireUser({ allowPendingSetup: true })
  if (user.mustChangePassword) redirect(ROUTES.changePassword)
  if (user.twoFactorEnabled) redirect("/account")
  const policy = await readTwoFactorPolicy()
  const forced = twoFactorRequiredFor(user.role, policy)
  const forcedAdmin = user.role === "admin" && policy.admin
  const t = tAuth.enable2fa
  // fail-closed read (DB hiccup): do not claim Cài đặt forces it - say we could not check
  const description = policy.unverified
    ? t.descriptionUnverified
    : forcedAdmin
      ? t.descriptionForced
      : forced
        ? t.descriptionForcedAll
        : user.role === "admin"
          ? t.descriptionRecommendedAdmin
          : t.description
  return (
    <AuthCard wide title={t.title} description={description}>
      <EnableTwoFactorFlow
        email={user.email}
        doneHref={forced ? "/" : "/account"}
        begin={beginTwoFactorSetupAction}
      />
      <div className="mt-6 flex justify-center">
        {forced ? (
          <form action={signOutAction}>
            <Button
              type="submit"
              variant="link"
              className="h-10 text-muted-foreground"
            >
              {common.user.signOut}
            </Button>
          </form>
        ) : (
          <Button asChild variant="link" className="h-10 text-muted-foreground">
            <Link href="/account">{t.backToAccount}</Link>
          </Button>
        )}
      </div>
    </AuthCard>
  )
}
