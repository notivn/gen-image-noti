import { describe, expect, it } from "vitest"

import { JOBS } from "./handlers"
import { JOB_NAMES } from "./names"
import { assertUniqueJobNames } from "./registry"

describe("job registry", () => {
  it("mỗi hàng đợi có đúng 1 handler và đủ 3 job nền tảng", () => {
    expect(() => assertUniqueJobNames(JOBS)).not.toThrow()
    expect(JOBS.map((j) => j.name).sort()).toEqual(
      Object.values(JOB_NAMES).sort()
    )
    expect(() => assertUniqueJobNames([JOBS[0]!, JOBS[0]!])).toThrow(
      /registered twice/
    )
  })

  it("generate-item chưa làm: báo lỗi rõ ràng, không retry", async () => {
    const job = JOBS.find((j) => j.name === "generate-item")!
    expect(job.queue?.retryLimit).toBe(0)
    await expect(
      job.handler(
        { itemId: "x" },
        {
          jobId: "1",
          signal: new AbortController().signal,
          log: () => {},
        }
      )
    ).rejects.toThrow("not implemented")
  })
})
