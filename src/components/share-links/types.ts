// Client-side shapes of the share-link UI: the server actions passed down from pages (components never import
// src/server at runtime) + the read models re-exported as types.
import type { ActionResult } from "@/lib/action-result"
import type {
  CreatedShareLink,
  ShareLinkView,
} from "@/server/services/share-links"

export type { CreatedShareLink, ShareLinkView }

export interface ShareLinkActions {
  create: (input: unknown) => Promise<ActionResult<CreatedShareLink>>
  update: (input: unknown) => Promise<ActionResult>
  revoke: (input: unknown) => Promise<ActionResult>
  remove: (input: unknown) => Promise<ActionResult>
  listForItem: (input: unknown) => Promise<ActionResult<ShareLinkView[]>>
}

/** the image a share dialog is about */
export interface ShareTarget {
  itemId: string
  /** 1-based number shown to the user */
  n: number
}
