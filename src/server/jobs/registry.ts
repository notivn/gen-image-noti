// Registers every job of ./handlers.ts on a started PgBoss (scripts/worker.ts). Creates every queue BEFORE any
// schedule (pg-boss 12), schedules crons in APP_TIMEZONE and starts one worker per queue.
// Ported from Ads-Agent-Simple src/server/jobs/registry.ts (v0.19.0, 9b85898).
import type { PgBoss } from "pg-boss"

import { JOBS } from "./handlers"
import { RETIRED_JOB_NAMES, type JobName } from "./names"
import { jobTimezone, type JobDefinition } from "./types"

export interface RegisterJobsOptions {
  /** aborted when the worker is shutting down (passed to every handler) */
  signal: AbortSignal
  log: (msg: string) => void
  /** one-line, secret-free error text (safeErrorForLog) */
  errText: (e: unknown) => string
  /** defaults to JOBS (tests pass a subset) */
  jobs?: readonly JobDefinition<Record<string, unknown>>[]
}

/** Fail fast on a duplicated queue name (two handlers for one job would race). */
export function assertUniqueJobNames(
  jobs: readonly Pick<JobDefinition, "name">[]
): void {
  const seen = new Set<JobName>()
  for (const j of jobs) {
    if (seen.has(j.name)) throw new Error(`job "${j.name}" registered twice`)
    seen.add(j.name)
  }
}

async function retireQueues(
  boss: PgBoss,
  opts: Pick<RegisterJobsOptions, "log" | "errText">
): Promise<void> {
  for (const name of RETIRED_JOB_NAMES) {
    try {
      if (!(await boss.getQueue(name))) continue
      await boss.unschedule(name)
      await boss.deleteQueue(name)
      opts.log(`retired queue ${name}`)
    } catch (e) {
      opts.log(`retire queue ${name} failed: ${opts.errText(e)}`)
    }
  }
}

export async function registerAllJobs(
  boss: PgBoss,
  opts: RegisterJobsOptions
): Promise<JobName[]> {
  const jobs = opts.jobs ?? JOBS
  assertUniqueJobNames(jobs)
  await retireQueues(boss, opts)
  // 1. every queue first; createQueue never changes an existing queue -> updateQueue applies the current options
  for (const job of jobs) {
    const options = {
      expireInSeconds: job.queue?.expireInSeconds ?? 15 * 60,
      retryLimit: job.queue?.retryLimit ?? 2,
      retryDelay: job.queue?.retryDelay ?? 60,
      retryBackoff: job.queue?.retryBackoff ?? true,
    }
    await boss.createQueue(job.name, options)
    await boss.updateQueue(job.name, options)
  }
  // 2. schedules + start-up runs + workers
  for (const job of jobs) {
    if (job.cron) {
      await boss.schedule(job.name, job.cron, null, { tz: jobTimezone(job) })
      opts.log(`scheduled ${job.name} "${job.cron}" (${jobTimezone(job)})`)
    }
    if (job.runOnStart) {
      // one run per 10 minutes at most, however often the worker restarts
      await boss.send(
        job.name,
        {},
        { singletonKey: `${job.name}:start`, singletonSeconds: 600 }
      )
    }
    await boss.work<Record<string, unknown>>(
      job.name,
      {
        batchSize: 1,
        localConcurrency: job.work?.localConcurrency ?? 1,
        ...(job.work?.localGroupConcurrency
          ? { localGroupConcurrency: job.work.localGroupConcurrency }
          : {}),
      },
      async ([j]) => {
        if (!j) return
        const started = Date.now()
        try {
          const out = await job.handler(j.data ?? {}, {
            jobId: j.id,
            signal:
              job.useJobSignal && j.signal
                ? AbortSignal.any([opts.signal, j.signal])
                : opts.signal,
            log: (msg) => opts.log(`${job.name}#${j.id}: ${msg}`),
          })
          opts.log(
            `${job.name}#${j.id} done in ${Date.now() - started} ms ${out ? JSON.stringify(out).slice(0, 500) : ""}`
          )
          return out
        } catch (e) {
          opts.log(`${job.name}#${j.id} failed: ${opts.errText(e)}`)
          throw new Error(opts.errText(e))
        }
      }
    )
  }
  return jobs.map((j) => j.name)
}
