// Contract for background jobs run by scripts/worker.ts (pg-boss). Framework-agnostic: job modules must not import
// "next/*" or "server-only" (they are bundled into dist/worker.mjs). Ported from Ads-Agent-Simple (v0.19.0).
import type { JobName } from "./names"

export interface JobContext {
  jobId: string
  /** aborted when the worker is shutting down (+ when pg-boss gives up on the job, for jobs with useJobSignal) */
  signal: AbortSignal
  log: (msg: string) => void
}

export interface JobQueueOptions {
  /** seconds before a running job is considered failed (default 15 min) */
  expireInSeconds?: number
  retryLimit?: number
  retryDelay?: number
  retryBackoff?: boolean
}

export interface JobDefinition<D = Record<string, unknown>> {
  /** pg-boss queue name - always one of JOB_NAMES (./names.ts) */
  name: JobName
  /** 5-field cron; omit for on-demand jobs (sent with sendJob) */
  cron?: string
  /** IANA time zone for `cron` (default APP_TIMEZONE / Asia/Ho_Chi_Minh) */
  tz?: string
  /** also enqueue one run when the worker starts (singleton: a restart loop cannot pile up runs) */
  runOnStart?: boolean
  queue?: JobQueueOptions
  /** jobs of this queue processed in parallel by this worker (default 1) */
  work?: { localConcurrency?: number; localGroupConcurrency?: number }
  /** true: ctx.signal also aborts when pg-boss abandons this job (expired). Only for jobs safe to stop anywhere. */
  useJobSignal?: boolean
  /** handlers must be idempotent (pg-boss may retry) */
  handler: (data: D, ctx: JobContext) => Promise<unknown>
}

export const DEFAULT_JOB_TZ = "Asia/Ho_Chi_Minh"

export function jobTimezone(job: Pick<JobDefinition, "tz">): string {
  return job.tz ?? process.env.APP_TIMEZONE ?? DEFAULT_JOB_TZ
}

/** Run `fn` over `items` with at most `limit` in flight; stops scheduling new items when aborted. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const results: R[] = []
  let next = 0
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (next < items.length && !signal?.aborted) {
        const i = next++
        results[i] = await fn(items[i]!)
      }
    }
  )
  await Promise.all(workers)
  return results
}
