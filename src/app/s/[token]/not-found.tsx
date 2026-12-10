// The ONE answer for every dead share link (unknown, malformed, expired, revoked, deleted image / batch, banned
// creator): same page, same 404 status, so a link cannot be probed for which of these it is.
import type { Metadata } from "next"
import { Unlink04Icon } from "@hugeicons/core-free-icons"

import { shareLinks as t } from "@/lib/i18n/vi/share-links"

import { ShareCard, ShareFrame } from "./share-frame"

export const metadata: Metadata = {
  title: { absolute: t.public.goneTitle },
  robots: { index: false, follow: false },
}

export default function ShareNotFound() {
  return (
    <ShareFrame>
      <ShareCard
        icon={Unlink04Icon}
        title={t.public.goneTitle}
        description={t.public.goneDescription}
      />
    </ShareFrame>
  )
}
