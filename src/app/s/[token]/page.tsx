// Public page of a share link: /s/<token> (.agents/references/share-links.md). No app chrome and nothing internal
// (no prompt, batch name, user, asset id): only the image, served by ./image/route.ts which re-checks the link.
// Access is decided on EVERY request by checkShareAccess (mode, expiry, revoked, deleted image / batch, banned
// creator); every dead case is the same 404 (./not-found.tsx). Mode "account" without a session -> /login?next=<this
// path>; mode "password" without a valid unlock cookie -> the password form.
// No loading.tsx on purpose: a Suspense boundary would stream status 200 before notFound() / redirect() run (same
// exception as /setup, noti-design-system.md "Skeleton").
import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"

import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import {
  checkShareAccess,
  recordShareView,
} from "@/server/services/share-links"
import {
  shareCookieKey,
  shareLoginUrl,
  shareViewer,
} from "@/server/share/request"
import { isWellFormedShareToken, sharePath } from "@/server/share/token"
import { unlockShareLinkAction } from "@/server/actions/share-public"

import { ShareFrame } from "./share-frame"
import { SharePasswordForm } from "./share-password-form"
import { SharedImage } from "./shared-image"

export const dynamic = "force-dynamic"

// neutral title / no description: the page says nothing about the app that made the image
export const metadata: Metadata = {
  title: { absolute: t.public.metaTitle },
  description: null,
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  referrer: "no-referrer",
  openGraph: null,
  twitter: null,
}

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  if (!isWellFormedShareToken(token)) notFound()
  const { access, share } = await checkShareAccess(
    token,
    await shareViewer(),
    shareCookieKey()
  )
  if (access === "gone" || !share) notFound()
  if (access === "login") redirect(shareLoginUrl(token))
  if (access === "password")
    return (
      <ShareFrame>
        <SharePasswordForm token={token} unlock={unlockShareLinkAction} />
      </ShareFrame>
    )
  await recordShareView(share.link.id)
  const src = `${sharePath(token)}/image`
  return (
    <ShareFrame className="gap-3 sm:gap-4">
      <SharedImage
        src={src}
        downloadHref={share.link.allowDownload ? `${src}?download=1` : null}
        width={share.output?.width ?? null}
        height={share.output?.height ?? null}
      />
    </ShareFrame>
  )
}
