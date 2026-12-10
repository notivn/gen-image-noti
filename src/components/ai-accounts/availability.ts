// Gateway state for the "Thêm kết nối" chooser. Both choices are ALWAYS clickable (owner: ChatGPT and Gemini are on by
// default so users can add connections themselves); when a gateway is not configured or not reachable the tile and the
// add dialog show a warning instead, and the server answers with the real error if saving fails. Pure, tested.
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

import type { AiAccountsViewData } from "./types"

/** null = gateway ready; otherwise the short warning shown on the (still clickable) tile. */
export function addAvailability(
  data: Pick<AiAccountsViewData, "fake" | "chatgpt" | "gemini">
): { chatgpt: string | null; gemini: string | null } {
  if (data.fake) return { chatgpt: null, gemini: null }
  const cg = data.chatgpt
  const gm = data.gemini
  return {
    chatgpt: !cg.configured
      ? t.connect.unavailable
      : !cg.reachable
        ? t.connect.unavailableDown
        : null,
    gemini:
      !gm.configured || !gm.adminConfigured
        ? t.connect.unavailable
        : !gm.reachable
          ? t.connect.unavailableDown
          : null,
  }
}
