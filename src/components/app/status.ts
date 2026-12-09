// Status -> tone + Vietnamese label. Pure (no React) so it can be unit-tested and reused.
// GEN-IMAGE: status kinds replaced with this app's (batch, item, AI account) - the Ads kinds do not exist here.
import { common } from "@/lib/i18n/vi/common"
import type {
  AiAccountStatus,
  BatchStatus,
  ItemStatus,
} from "@/server/db/enums"

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral"

export interface StatusKindMap {
  batch: BatchStatus
  item: ItemStatus
  aiAccount: AiAccountStatus
}
export type StatusKind = keyof StatusKindMap

const TONES: { [K in StatusKind]: Record<StatusKindMap[K], StatusTone> } = {
  batch: {
    queued: "neutral",
    running: "info",
    done: "success",
    partial: "warning",
    failed: "danger",
    cancelled: "neutral",
  },
  item: {
    queued: "neutral",
    generating: "info",
    processing: "info",
    done: "success",
    failed: "danger",
    cancelled: "neutral",
  },
  aiAccount: {
    active: "success",
    usage_limited: "warning",
    auth_failed: "danger",
    blocked: "danger",
    disabled: "neutral",
  },
}

export interface StatusMeta {
  label: string
  tone: StatusTone
}

/** Maps a raw status string to its label/tone; unknown values fall back to a neutral "Không rõ". */
export function getStatusMeta<K extends StatusKind>(
  kind: K,
  status: StatusKindMap[K] | (string & {})
): StatusMeta {
  const labels = common.status[kind] as Record<string, string>
  const tones = TONES[kind] as Record<string, StatusTone>
  if (Object.prototype.hasOwnProperty.call(tones, status)) {
    return { label: labels[status] ?? status, tone: tones[status]! }
  }
  return { label: common.status.unknown, tone: "neutral" }
}

export function statusValues<K extends StatusKind>(
  kind: K
): StatusKindMap[K][] {
  return Object.keys(TONES[kind]) as StatusKindMap[K][]
}
