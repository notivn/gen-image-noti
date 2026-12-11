// Rough duration shown next to the "Tạo N ảnh" button (product.md §4.1): parallel slots for the provider preference
// (ChatGPT 2 per account, Gemini 1 per instance; "random" 1 per account of either, generation/scheduler.ts) x ~1-4
// minutes per image. Pure.
import type { AiProvider, ProviderPref } from "@/server/db/enums"

export function estimateMinutes(
  count: number,
  pref: ProviderPref,
  usable: Record<AiProvider, number>
): { min: number; max: number; accounts: number } | null {
  const chat = pref === "gemini" ? 0 : usable.chatgpt
  const gem = pref === "chatgpt" ? 0 : usable.gemini
  const slots = pref === "random" ? chat + gem : chat * 2 + gem
  if (slots === 0) return null
  const rounds = Math.ceil(Math.max(1, count) / slots)
  return { min: rounds, max: Math.max(2, rounds * 4), accounts: chat + gem }
}
