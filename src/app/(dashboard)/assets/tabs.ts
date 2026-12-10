// Kho tab ids (shared by the server page and the client tabs; a "use client" module cannot export plain values
// to a server component). Prompt templates moved to Quản trị → Prompt mẫu (/settings/prompts); the old
// ?tab=prompts link is redirected by the page.
export const ASSET_TABS = ["characters", "backgrounds", "logos"] as const
export type AssetTab = (typeof ASSET_TABS)[number]

export function parseAssetTab(raw: string | string[] | undefined): AssetTab {
  return ASSET_TABS.find((t) => t === raw) ?? "characters"
}
