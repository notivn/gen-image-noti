// Progress rows of an update request (pure): which of drain / backup / pull / migrate / restart / healthcheck is done,
// running, waiting or failed, given the status + step the updater wrote (update-system.md).
// Adapted from Ads-Agent-Simple src/components/settings/update-steps.ts (v0.19.0), release mode only.
import {
  UPDATE_STEPS,
  type UpdateRequestStatus,
  type UpdateStepName,
} from "@/lib/update-types"

export type StepState = "done" | "current" | "todo" | "failed"

export interface StepRow {
  step: UpdateStepName
  state: StepState
}

export function stepRows(req: {
  status: UpdateRequestStatus
  step: UpdateStepName | null
}): StepRow[] {
  const idx =
    req.step && req.step !== "rollback" ? UPDATE_STEPS.indexOf(req.step) : -1
  const rows: StepRow[] = UPDATE_STEPS.map((step, i) => {
    let state: StepState
    switch (req.status) {
      case "pending":
        state = "todo"
        break
      case "succeeded":
        state = "done"
        break
      case "running":
        state =
          idx === -1
            ? i === 0
              ? "current"
              : "todo"
            : i < idx
              ? "done"
              : i === idx
                ? "current"
                : "todo"
        break
      case "failed":
        state =
          idx === -1
            ? i === 0
              ? "failed"
              : "todo"
            : i < idx
              ? "done"
              : i === idx
                ? "failed"
                : "todo"
        break
      case "rolled_back":
        state =
          idx === -1 ? "todo" : i < idx ? "done" : i === idx ? "failed" : "todo"
        break
    }
    return { step, state }
  })
  if (req.step === "rollback" || req.status === "rolled_back") {
    rows.push({
      step: "rollback",
      state: req.status === "running" ? "current" : "done",
    })
  }
  return rows
}

/** Request that finished (no longer pending/running). */
export function isFinished(status: UpdateRequestStatus): boolean {
  return (
    status === "succeeded" || status === "failed" || status === "rolled_back"
  )
}

/** First `max` non-empty lines of plain-text release notes, list markers removed (banner preview). */
export function noteHighlights(notes: string, max = 3): string[] {
  return notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s#>*•-]+/, "").trim())
    .filter((l) => l.length > 0)
    .slice(0, max)
}

/** GitHub release URL only (never an arbitrary link from the stored release). */
export function safeReleaseUrl(url: string): string | null {
  return /^https:\/\/github\.com\//.test(url) ? url : null
}
