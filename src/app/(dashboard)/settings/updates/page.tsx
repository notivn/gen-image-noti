// Cập nhật hệ thống (/settings/updates, admin): running version, latest release (escaped notes), live progress of an
// update with the technical log tail, history (10), updater status, manual commands when the updater is offline.
// Page, actions and /api/updates/status each re-check the admin role.
import type { Metadata } from "next"

import { UpdatesView } from "@/components/updates/updates-view"
import { updates as t } from "@/lib/i18n/vi/updates"
import {
  checkForUpdatesAction,
  startUpdateAction,
} from "@/server/actions/updates"
import { requireAdmin } from "@/server/auth/session"
import { getUpdateStatus } from "@/server/updates/service"

export const metadata: Metadata = { title: t.metaTitle }

export default async function UpdatesPage() {
  const { user } = await requireAdmin()
  const status = await getUpdateStatus(user)
  return (
    <div className="flex w-full max-w-5xl flex-col">
      <UpdatesView
        initial={status}
        twoFactorEnabled={user.twoFactorEnabled}
        actions={{ check: checkForUpdatesAction, start: startUpdateAction }}
      />
    </div>
  )
}
