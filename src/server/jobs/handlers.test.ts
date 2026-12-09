import { describe, expect, it } from "vitest"

import { JOBS } from "./handlers"
import { JOB_NAMES } from "./names"
import { assertUniqueJobNames } from "./registry"

describe("job registry", () => {
  it("mỗi hàng đợi có đúng 1 handler và đủ các job nền tảng", () => {
    expect(() => assertUniqueJobNames(JOBS)).not.toThrow()
    expect(JOBS.map((j) => j.name).sort()).toEqual(
      Object.values(JOB_NAMES).sort()
    )
    expect(() => assertUniqueJobNames([JOBS[0]!, JOBS[0]!])).toThrow(
      /registered twice/
    )
  })

  it("generate-item: không retry ở pg-boss, payload sai thì bỏ qua", async () => {
    const job = JOBS.find((j) => j.name === "generate-item")!
    expect(job.queue?.retryLimit).toBe(0)
    await expect(
      job.handler({ itemId: 42 } as never, {
        jobId: "1",
        signal: new AbortController().signal,
        log: () => {},
      })
    ).resolves.toEqual({ skipped: "invalid job data" })
  })
})
