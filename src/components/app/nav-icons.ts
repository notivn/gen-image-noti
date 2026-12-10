import {
  AiBrain01Icon,
  AiMagicIcon,
  Album01Icon,
  Archive01Icon,
  BookOpen01Icon,
  CircleArrowUp02Icon,
  DashboardSquare01Icon,
  Image02Icon,
  Link04Icon,
  MoreHorizontalIcon,
  NoteEditIcon,
  UserCircleIcon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"

import type { NavIconKey } from "./nav"

// GEN-IMAGE: icon set of this app's menu (product.md §3; names checked against @hugeicons/core-free-icons 4.3.5).
export const NAV_ICONS: Record<NavIconKey, IconSvgElement> = {
  dashboard: DashboardSquare01Icon,
  studio: AiMagicIcon,
  library: Album01Icon,
  shares: Link04Icon,
  assets: Archive01Icon,
  guide: BookOpen01Icon,
  aiAccounts: AiBrain01Icon,
  prompts: NoteEditIcon,
  imageProcessing: Image02Icon,
  users: UserMultipleIcon,
  updates: CircleArrowUp02Icon,
  account: UserCircleIcon,
  menu: MoreHorizontalIcon,
}
