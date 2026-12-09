"use client"
// Live progress of one batch: polls GET /api/batches/[id]/status every 2 s while the batch is not terminal, pauses
// while the tab is hidden (polls at once when it comes back), backs off on network errors, and calls `onFinished`
// once when the batch reaches a terminal state (the page then refreshes its server data). A new `initial` (after
// router.refresh()) replaces the local state. 401 / 404 stop polling and are reported (`lost`) so the page can say
// that the progress no longer updates. Pure rules live in ./batch-poll.ts.
import * as React from "react"

import type { BatchStatusPayload } from "@/server/services/library"

import {
  isTerminalBatch,
  nextPollDelay,
  POLL_INTERVAL_MS,
  shouldPoll,
  statusUrl,
} from "./batch-poll"

/** why polling stopped for good: signed out (401) or the batch is gone / no longer visible (404) */
export type BatchStatusLost = "signedOut" | "gone"

export interface BatchStatusState {
  data: BatchStatusPayload
  /** the last poll failed (shown as a quiet "reconnecting" hint) */
  stale: boolean
  lost: BatchStatusLost | null
}

function subscribeVisibility(cb: () => void) {
  document.addEventListener("visibilitychange", cb)
  return () => document.removeEventListener("visibilitychange", cb)
}

function useDocumentHidden(): boolean {
  return React.useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === "hidden",
    () => false
  )
}

export function useBatchStatus(
  initial: BatchStatusPayload,
  opts: {
    onFinished?: (data: BatchStatusPayload) => void
    onUpdate?: (prev: BatchStatusPayload, next: BatchStatusPayload) => void
  } = {}
): BatchStatusState {
  const [state, setState] = React.useState<{
    source: BatchStatusPayload
    data: BatchStatusPayload
    stale: boolean
    lost: BatchStatusLost | null
  }>({ source: initial, data: initial, stale: false, lost: null })
  // server data changed (router.refresh): start over from it
  if (state.source !== initial) {
    setState({ source: initial, data: initial, stale: false, lost: null })
  }
  const hidden = useDocumentHidden()
  const status = state.source !== initial ? initial.status : state.data.status
  const batchId = initial.id

  const optsRef = React.useRef(opts)
  React.useEffect(() => {
    optsRef.current = opts
  })
  const dataRef = React.useRef(state.data)
  React.useEffect(() => {
    dataRef.current = state.data
  }, [state.data])

  const firstRunRef = React.useRef(true)
  React.useEffect(() => {
    if (!shouldPoll(status, hidden)) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0

    // No AbortController on purpose: aborting the in-flight poll on cleanup surfaced as an unhandled
    // "AbortError" in the Next dev overlay right when a batch finished. The request is tiny; a late answer is
    // simply ignored through `cancelled`.
    const tick = async () => {
      try {
        const res = await fetch(statusUrl(batchId), {
          cache: "no-store",
          headers: { Accept: "application/json" },
        })
        if (cancelled) return
        if (res.status === 404 || res.status === 401) {
          // deleted / signed out: stop polling and say so (the grid would otherwise freeze silently)
          cancelled = true
          const lost: BatchStatusLost =
            res.status === 401 ? "signedOut" : "gone"
          setState((s) => ({ ...s, stale: false, lost }))
          return
        }
        if (!res.ok) throw new Error(`status ${res.status}`)
        const next = (await res.json()) as BatchStatusPayload
        if (cancelled) return
        failures = 0
        const prev = dataRef.current
        dataRef.current = next
        setState((s) => ({ ...s, data: next, stale: false }))
        optsRef.current.onUpdate?.(prev, next)
        if (isTerminalBatch(next.status)) {
          cancelled = true
          optsRef.current.onFinished?.(next)
          return
        }
      } catch {
        if (cancelled) return
        failures++
        setState((s) => (s.stale ? s : { ...s, stale: true }))
      }
      if (!cancelled) timer = setTimeout(tick, nextPollDelay(failures))
    }

    // the server data is fresh on mount: first poll after the normal interval; when the tab becomes visible again
    // (or the status changed) poll at once
    timer = setTimeout(tick, firstRunRef.current ? POLL_INTERVAL_MS : 0)
    firstRunRef.current = false
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [batchId, status, hidden])

  return { data: state.data, stale: state.stale, lost: state.lost }
}
