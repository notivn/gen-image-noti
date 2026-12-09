"use client"

// One shared clock per interval: every component asking for "now, refreshed every N ms" (RelativeTime, batch
// progress...) subscribes to the same setInterval instead of starting its own - a page with 50 cards runs one
// timer, not 50. Pure render: the time is read through useSyncExternalStore (0 on the server).
import * as React from "react"

interface Clock {
  listeners: Set<() => void>
  timer: ReturnType<typeof setInterval> | null
}

const clocks = new Map<number, Clock>()
const subscribers = new Map<number, (onChange: () => void) => () => void>()

/** subscribe function of the shared clock ticking every `ms` (stable per `ms`; ms <= 0 = never ticks) */
export function subscribeClock(
  ms: number
): (onChange: () => void) => () => void {
  const existing = subscribers.get(ms)
  if (existing) return existing
  const subscribe = (onChange: () => void) => {
    if (!(ms > 0)) return () => {}
    let clock = clocks.get(ms)
    if (!clock) {
      clock = { listeners: new Set(), timer: null }
      clocks.set(ms, clock)
    }
    const c = clock
    c.listeners.add(onChange)
    if (!c.timer)
      c.timer = setInterval(() => {
        for (const l of [...c.listeners]) l()
      }, ms)
    return () => {
      c.listeners.delete(onChange)
      if (!c.listeners.size && c.timer) {
        clearInterval(c.timer)
        c.timer = null
      }
    }
  }
  subscribers.set(ms, subscribe)
  return subscribe
}

/** number of running shared timers (tests) */
export function activeClockCount(): number {
  let n = 0
  for (const c of clocks.values()) if (c.timer) n += 1
  return n
}

/** current time rounded down to `ms`, re-rendered every `ms` - 0 on the server and during hydration */
export function useNow(ms = 30_000): number {
  const bucket = React.useSyncExternalStore(
    subscribeClock(ms),
    () => Math.floor(Date.now() / ms),
    () => 0
  )
  return bucket * ms
}
