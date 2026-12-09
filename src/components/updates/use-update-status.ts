"use client"

// Polls GET /api/updates/status: every 2.5 s while a request is open, every 30 s when idle (only in a visible tab).
// Survives the web container restarting mid-update: a failed fetch / 502 / 503 is "reconnecting", never an error.
// When the reported version differs from the one this page was loaded with, the new build is up.
// Adapted from Ads-Agent-Simple src/components/settings/use-update-status.ts (v0.19.0).
import * as React from "react"

import type { UpdateStatus } from "@/lib/update-types"

export type LinkState = "ok" | "reconnecting" | "session_ended"

export const POLL_ACTIVE_MS = 2_500
export const POLL_IDLE_MS = 30_000

export function useUpdateStatus(initial: UpdateStatus) {
  const [status, setStatus] = React.useState(initial)
  const [link, setLink] = React.useState<LinkState>("ok")
  const [versionChanged, setVersionChanged] = React.useState(false)
  /** the request whose progress this page shows (seen active, or started from here) */
  const [watchedId, setWatchedId] = React.useState<string | null>(
    initial.active?.id ?? null
  )
  const baseVersion = React.useRef(initial.current)
  const inflight = React.useRef(false)
  const activeRef = React.useRef(!!initial.active)

  const refresh = React.useCallback(async () => {
    if (inflight.current) return
    inflight.current = true
    try {
      const res = await fetch("/api/updates/status", {
        cache: "no-store",
        credentials: "same-origin",
        headers: { accept: "application/json" },
      })
      const json =
        res.headers.get("content-type")?.includes("application/json") ?? false
      if (
        res.status === 401 ||
        res.status === 404 ||
        (res.ok && (res.redirected || !json))
      ) {
        setLink("session_ended")
        return
      }
      if (!res.ok || !json) {
        setLink("reconnecting")
        return
      }
      const data = (await res.json()) as UpdateStatus
      activeRef.current = !!data.active
      setStatus(data)
      setLink("ok")
      if (data.active) setWatchedId(data.active.id)
      if (data.current !== baseVersion.current) setVersionChanged(true)
    } catch {
      setLink("reconnecting")
    } finally {
      inflight.current = false
    }
  }, [])

  React.useEffect(() => {
    const every = Math.round(POLL_IDLE_MS / POLL_ACTIVE_MS)
    let ticks = 0
    const id = setInterval(() => {
      ticks++
      if (activeRef.current) void refresh()
      else if (ticks % every === 0 && !document.hidden) void refresh()
    }, POLL_ACTIVE_MS)
    return () => clearInterval(id)
  }, [refresh])

  /** apply a snapshot returned by an action (e.g. "Kiểm tra ngay") */
  const apply = React.useCallback((next: UpdateStatus) => {
    activeRef.current = !!next.active
    setStatus(next)
  }, [])

  /** start fast polling right away (an update was just queued from this page) */
  const watch = React.useCallback(
    (id: string) => {
      activeRef.current = true
      setWatchedId(id)
      void refresh()
    },
    [refresh]
  )

  return { status, link, versionChanged, watchedId, watch, refresh, apply }
}

/** Reload the page once the watched request succeeded or the new build answers (1.5 s later). */
export function useReloadWhenUpdated(done: boolean): void {
  React.useEffect(() => {
    if (!done) return
    const id = setTimeout(() => window.location.reload(), 1500)
    return () => clearTimeout(id)
  }, [done])
}

/** The request whose progress to show: the open one, or the one this page watched until it finished. */
export function progressOf(status: UpdateStatus, watchedId: string | null) {
  const progress =
    status.active ??
    (watchedId
      ? (status.history.find((h) => h.id === watchedId) ?? null)
      : null)
  const watching = !!progress && (!!status.active || progress.id === watchedId)
  return { progress, watching }
}
