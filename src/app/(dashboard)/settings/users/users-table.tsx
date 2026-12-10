"use client"

// Users list (admin): desktop table + phone cards inside a Panel, a summary panel (counts, roles) on the right from
// xl, row menu, and the per-row dialogs.
// Ported from Ads-Agent-Simple src/app/(dashboard)/users/users-table.tsx (v0.19.0), trimmed to this app's scope:
// change role, reset password, reset 2FA, ban / unban (no Telegram, Zalo, approvals, sessions sheet, delete).
import * as React from "react"
import {
  Key01Icon,
  MoreHorizontalIcon,
  ShieldKeyIcon,
  SquareLock01Icon,
  SquareUnlock01Icon,
  UserCircleIcon,
  UserSwitchIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import {
  ConfirmDialog,
  createDataTableColumnHelper,
  DataTable,
  Panel,
  ReauthDialog,
  RelativeTime,
  ToneBadge,
} from "@/components/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { common } from "@/lib/i18n/vi/common"
import { users as tUsers } from "@/lib/i18n/vi/users"
import { REAUTH_REQUIRED_FIELD } from "@/lib/schemas/reauth"

import { RoleBadge } from "./role-badge"
import { ChangeRoleDialog, ResetPasswordDialog } from "./row-dialogs"
import type { UserActions, UserRow } from "./types"
import { UserAvatar } from "./user-avatar"

type DialogKind = "role" | "password" | "reset2fa" | "ban" | "unban"

/**
 * `fresh`: the acting admin's session was still fresh (signed in / re-authenticated <= 10 min ago) when the dialog
 * opened - staff password/2FA resets then skip the password prompt. UI hint only: the server decides and answers
 * `fieldErrors._reauth` when it wants the password after all.
 */
type DialogState = { kind: DialogKind; user: UserRow; fresh: boolean }

/** margin so a dialog opened just before the window ends does not submit into an expired one */
const FRESH_MARGIN_MS = 30_000

const col = createDataTableColumnHelper<UserRow>()

function UserStatus({ u }: { u: UserRow }) {
  if (u.banned)
    return <ToneBadge tone="danger">{tUsers.status.banned}</ToneBadge>
  if (u.mustChangePassword)
    return (
      <ToneBadge tone="warning">{tUsers.status.mustChangePassword}</ToneBadge>
    )
  return <ToneBadge tone="success">{tUsers.status.active}</ToneBadge>
}

/** The label names 2FA itself, so it reads right on phone cards (no column header there). */
function TwoFactorBadge({ on }: { on: boolean }) {
  return (
    <ToneBadge tone={on ? "success" : "neutral"}>
      {on ? tUsers.twoFactorOn : tUsers.twoFactorOff}
    </ToneBadge>
  )
}

/** Avatar + name (+ "Bạn") over email; both lines truncate so a long name/email never widens the table. */
function UserIdentity({ u, self }: { u: UserRow; self: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <UserAvatar
        name={u.name}
        email={u.email}
        admin={u.role === "admin"}
        className="shrink-0"
      />
      <div className="min-w-0">
        <p className="flex items-center gap-2 leading-5 font-medium">
          <span className="truncate">{u.name || tUsers.noName}</span>
          {self && (
            <Badge variant="outline" className="shrink-0 rounded-full">
              {tUsers.you}
            </Badge>
          )}
        </p>
        <p className="truncate text-[13px] leading-5 text-muted-foreground">
          {u.email}
        </p>
      </div>
    </div>
  )
}

function RowMenu({
  u,
  self,
  onOpen,
}: {
  u: UserRow
  self: boolean
  onOpen: (kind: DialogKind, u: UserRow) => void
}) {
  const open = (kind: DialogKind) => onOpen(kind, u)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-10 md:size-8"
          aria-label={tUsers.rowActions.menu(u.name || u.email)}
        >
          <HugeiconsIcon
            icon={MoreHorizontalIcon}
            strokeWidth={2}
            aria-hidden
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        {self ? (
          <>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              {tUsers.rowActions.selfHint}
            </DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link href="/account">
                <HugeiconsIcon
                  icon={UserCircleIcon}
                  strokeWidth={2}
                  aria-hidden
                />
                {tUsers.rowActions.openAccount}
              </Link>
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuItem onSelect={() => open("role")}>
              <HugeiconsIcon
                icon={UserSwitchIcon}
                strokeWidth={2}
                aria-hidden
              />
              {tUsers.rowActions.changeRole}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => open("password")}>
              <HugeiconsIcon icon={Key01Icon} strokeWidth={2} aria-hidden />
              {tUsers.rowActions.resetPassword}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => open("reset2fa")}
              disabled={!u.twoFactorEnabled}
            >
              <HugeiconsIcon icon={ShieldKeyIcon} strokeWidth={2} aria-hidden />
              {tUsers.rowActions.reset2fa}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {u.banned ? (
              <DropdownMenuItem onSelect={() => open("unban")}>
                <HugeiconsIcon
                  icon={SquareUnlock01Icon}
                  strokeWidth={2}
                  aria-hidden
                />
                {tUsers.rowActions.unban}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => open("ban")}
              >
                <HugeiconsIcon
                  icon={SquareLock01Icon}
                  strokeWidth={2}
                  aria-hidden
                />
                {tUsers.rowActions.ban}
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function UsersTable({
  users,
  currentUserId,
  actorTwoFactor,
  reauthFreshUntil,
  actions,
}: {
  users: UserRow[]
  currentUserId: string
  /** acting admin has 2FA -> re-auth asks for the TOTP code */
  actorTwoFactor: boolean
  /** epoch ms until which the acting admin's session is fresh (null = not fresh) */
  reauthFreshUntil: number | null
  actions: UserActions
}) {
  const router = useRouter()
  const [dialog, setDialog] = React.useState<DialogState | null>(null)
  const refresh = React.useCallback(() => router.refresh(), [router])
  const close = () => setDialog(null)
  const openDialog = React.useCallback(
    (kind: DialogKind, user: UserRow) =>
      setDialog({
        kind,
        user,
        fresh:
          reauthFreshUntil !== null &&
          Date.now() < reauthFreshUntil - FRESH_MARGIN_MS,
      }),
    [reauthFreshUntil]
  )

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor((u) => u.name || u.email, {
          id: "name",
          header: tUsers.columns.user,
          meta: {
            className: "w-full max-w-0 min-w-52",
            headerClassName: "w-full",
          },
          cell: ({ row }) => (
            <UserIdentity
              u={row.original}
              self={row.original.id === currentUserId}
            />
          ),
        }),
        col.accessor("role", {
          header: tUsers.columns.role,
          cell: ({ row }) => <RoleBadge role={row.original.role} />,
        }),
        col.accessor("twoFactorEnabled", {
          header: tUsers.columns.twoFactor,
          cell: ({ getValue }) => <TwoFactorBadge on={getValue()} />,
        }),
        col.accessor("banned", {
          header: tUsers.columns.status,
          cell: ({ row }) => <UserStatus u={row.original} />,
        }),
        col.accessor("lastLoginAt", {
          header: tUsers.columns.lastLogin,
          sortUndefined: "last",
          cell: ({ getValue }) => {
            const v = getValue()
            return v ? (
              <RelativeTime value={v} className="text-muted-foreground" />
            ) : (
              <span className="text-muted-foreground">
                {tUsers.neverLoggedIn}
              </span>
            )
          },
        }),
        col.display({
          id: "actions",
          header: () => (
            <span className="sr-only">{tUsers.columns.actions}</span>
          ),
          enableSorting: false,
          meta: {
            align: "end",
            className: "w-12 pl-0",
            label: tUsers.columns.actions,
          },
          cell: ({ row }) => (
            <RowMenu
              u={row.original}
              self={row.original.id === currentUserId}
              onOpen={openDialog}
            />
          ),
        }),
      ]),
    [currentUserId, openDialog]
  )

  /** null result = the request never got an answer (network), not a missing user */
  async function runConfirm(
    fn: () => Promise<{ ok: boolean; error?: string; message?: string } | null>,
    fallback: string
  ) {
    const res = await fn().catch(() => null)
    if (!res) {
      toast.error(common.networkError)
      return false
    }
    if (!res.ok) {
      toast.error(res.error ?? common.genericError)
      return false
    }
    toast.success(res.message ?? fallback)
    refresh()
    return true
  }

  const target = dialog?.user
  const label = target ? target.name || target.email : ""
  const targetIsAdmin = target?.role === "admin"
  // reset password / 2FA: always for an admin target, for staff once the session is no longer fresh
  const resetNeedsReauth = !!dialog && (targetIsAdmin || !dialog.fresh)
  const banning = dialog?.kind === "ban"
  const summary = [
    { label: tUsers.summary.total, value: users.length },
    {
      label: tUsers.summary.admins,
      value: users.filter((u) => u.role === "admin").length,
    },
    {
      label: tUsers.summary.staff,
      value: users.filter((u) => u.role === "staff").length,
    },
    {
      label: tUsers.summary.twoFactor,
      value: users.filter((u) => u.twoFactorEnabled).length,
    },
    {
      label: tUsers.summary.mustChange,
      value: users.filter((u) => u.mustChangePassword && !u.banned).length,
    },
    {
      label: tUsers.summary.banned,
      value: users.filter((u) => u.banned).length,
    },
  ]

  return (
    <>
      {/* Tạo ảnh layout: the list panel fills the width, a summary panel on the right from xl */}
      <div className="flex flex-col gap-4 lg:gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel
          title={tUsers.tableLabel}
          hint={tUsers.listHint}
          aside={
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {tUsers.count(users.length)}
            </span>
          }
          bodyClassName="p-0 lg:p-0 gap-0"
        >
          <DataTable
            ariaLabel={tUsers.tableLabel}
            columns={columns}
            data={users}
            getRowId={(r) => r.id}
            defaultSorting={[{ id: "name", desc: false }]}
            pageSize={25}
            renderMobileCard={(u) => {
              const self = u.id === currentUserId
              return (
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <UserIdentity u={u} self={self} />
                    <div className="flex flex-wrap gap-1.5">
                      <RoleBadge role={u.role} />
                      <TwoFactorBadge on={u.twoFactorEnabled} />
                      <UserStatus u={u} />
                    </div>
                    <p className="text-[13px] text-muted-foreground">
                      {tUsers.columns.lastLogin}:{" "}
                      {u.lastLoginAt ? (
                        <RelativeTime value={u.lastLoginAt} />
                      ) : (
                        tUsers.neverLoggedIn
                      )}
                    </p>
                  </div>
                  <RowMenu u={u} self={self} onOpen={openDialog} />
                </div>
              )
            }}
          />
        </Panel>
        <Panel
          title={tUsers.summary.title}
          hint={tUsers.summary.hint}
          className="xl:sticky xl:top-[calc(var(--app-topbar-offset,0px)+1rem)]"
          bodyClassName="gap-4"
        >
          <dl className="flex flex-col divide-y text-sm">
            {summary.map((r) => (
              <div
                key={r.label}
                className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <dt className="text-muted-foreground">{r.label}</dt>
                <dd className="font-medium tabular-nums">{r.value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-2 border-t pt-4">
            <p className="text-sm font-medium">{tUsers.summary.rolesTitle}</p>
            {(["admin", "staff"] as const).map((role) => (
              <div key={role} className="flex flex-col items-start gap-1">
                <RoleBadge role={role} />
                <p className="text-[13px] text-muted-foreground">
                  {tUsers.roleShort[role]}
                </p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {target && dialog?.kind === "role" && (
        <ChangeRoleDialog
          key={target.id}
          user={target}
          open
          onOpenChange={(o) => !o && close()}
          onDone={refresh}
          action={actions.changeRole}
          actorTwoFactor={actorTwoFactor}
        />
      )}
      {target && dialog?.kind === "password" && (
        <ResetPasswordDialog
          key={target.id}
          user={target}
          open
          onOpenChange={(o) => !o && close()}
          onDone={refresh}
          action={actions.resetPassword}
          actorTwoFactor={actorTwoFactor}
          needsReauth={resetNeedsReauth}
        />
      )}
      {target && dialog?.kind === "reset2fa" && resetNeedsReauth && (
        // another ADMIN's 2FA, or a staff member's once the session is no longer fresh: password (+ TOTP)
        <ReauthDialog
          open
          onOpenChange={(o) => !o && close()}
          destructive
          twoFactorEnabled={actorTwoFactor}
          idPrefix="reset2fa"
          hint={targetIsAdmin ? undefined : tUsers.reauthFreshHint}
          texts={{
            title: tUsers.reset2fa.title(label),
            description: tUsers.reset2fa.description,
            submit: tUsers.reset2fa.confirm,
          }}
          onSubmit={(reauth) => actions.reset2fa({ userId: target.id, reauth })}
          onSuccess={(_, message) => {
            toast.success(message ?? tUsers.toast.twoFactorReset)
            refresh()
          }}
        />
      )}
      {target && dialog?.kind === "reset2fa" && !resetNeedsReauth && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && close()}
          destructive
          title={tUsers.reset2fa.title(label)}
          description={tUsers.reset2fa.description}
          confirmLabel={tUsers.reset2fa.confirm}
          onConfirm={async () => {
            const res = await actions
              .reset2fa({ userId: target.id })
              .catch(() => null)
            // the session stopped being fresh meanwhile: switch to the password dialog
            if (res && !res.ok && res.fieldErrors?.[REAUTH_REQUIRED_FIELD]) {
              setDialog({ ...dialog, fresh: false })
              return false
            }
            return runConfirm(async () => res, tUsers.toast.twoFactorReset)
          }}
        />
      )}
      {target &&
        (dialog?.kind === "ban" || dialog?.kind === "unban") &&
        targetIsAdmin && (
          // banning / unbanning ANOTHER ADMIN: re-authenticate (password + TOTP)
          <ReauthDialog
            open
            onOpenChange={(o) => !o && close()}
            destructive={banning}
            twoFactorEnabled={actorTwoFactor}
            idPrefix="ban"
            hint={tUsers.adminTargetReauthHint}
            texts={{
              title: banning
                ? tUsers.ban.title(label)
                : tUsers.unban.title(label),
              description: banning
                ? tUsers.ban.description
                : tUsers.unban.description,
              submit: banning ? tUsers.ban.confirm : tUsers.unban.confirm,
            }}
            onSubmit={(reauth) =>
              actions.setBanned({ userId: target.id, banned: banning, reauth })
            }
            onSuccess={(_, message) => {
              toast.success(
                message ??
                  (banning ? tUsers.toast.banned : tUsers.toast.unbanned)
              )
              refresh()
            }}
          />
        )}
      {target &&
        (dialog?.kind === "ban" || dialog?.kind === "unban") &&
        !targetIsAdmin && (
          <ConfirmDialog
            open
            onOpenChange={(o) => !o && close()}
            destructive={banning}
            title={
              banning ? tUsers.ban.title(label) : tUsers.unban.title(label)
            }
            description={
              banning ? tUsers.ban.description : tUsers.unban.description
            }
            confirmLabel={banning ? tUsers.ban.confirm : tUsers.unban.confirm}
            onConfirm={() =>
              runConfirm(
                () => actions.setBanned({ userId: target.id, banned: banning }),
                banning ? tUsers.toast.banned : tUsers.toast.unbanned
              )
            }
          />
        )}
    </>
  )
}
