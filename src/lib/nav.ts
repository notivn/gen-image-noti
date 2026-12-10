// Navigation config + pure helpers (no React, no icon imports - icons live in components/app/nav-icons.ts so tests
// stay light). Adapted from Ads-Agent-Simple src/lib/nav.ts (v0.19.0, 9b85898) for this app's menu (product.md §3):
// Tổng quan, Tạo ảnh, Thư viện, Link chia sẻ, Kho, Hướng dẫn + "Quản trị" (admins only): Tài khoản AI, Prompt mẫu, Xử lý ảnh,
// Người dùng, Cập nhật.

import { common } from "@/lib/i18n/vi/common"

export type AppRole = "admin" | "staff"

export type NavIconKey =
  | "dashboard"
  | "studio"
  | "library"
  | "shares"
  | "assets"
  | "guide"
  | "aiAccounts"
  | "prompts"
  | "imageProcessing"
  | "users"
  | "updates"
  | "account"
  | "menu"

export interface NavItem {
  title: string
  href: string
  /** key into NAV_ICONS (components/app/nav-icons.ts) */
  icon: NavIconKey
  /** visible only to admins */
  adminOnly?: boolean
  /** extra search terms for the command palette */
  keywords?: string[]
  /** the item is active on every page under this prefix (default: href) */
  activeRoot?: string
}

/** Sidebar group 1: the daily work. */
export const NAV_MAIN: NavItem[] = [
  {
    title: common.nav.dashboard,
    href: "/",
    icon: "dashboard",
    keywords: ["tong quan", "tổng quan", "overview", "home"],
  },
  {
    title: common.nav.studio,
    href: "/studio",
    icon: "studio",
    keywords: [
      "tao anh",
      "tạo ảnh",
      "studio",
      "feedback",
      "ugc",
      "ghep anh",
      "ghép ảnh",
    ],
  },
  {
    title: common.nav.library,
    href: "/library",
    icon: "library",
    keywords: ["thu vien", "thư viện", "library", "lich su", "lịch sử", "tai"],
  },
  {
    title: common.nav.shares,
    href: "/library/shares",
    icon: "shares",
    keywords: [
      "link",
      "chia se",
      "chia sẻ",
      "share",
      "cong khai",
      "công khai",
      "thu hoi",
      "thu hồi",
    ],
  },
  {
    title: common.nav.assets,
    href: "/assets",
    icon: "assets",
    keywords: [
      "kho",
      "assets",
      "nhan vat",
      "nhân vật",
      "logo",
      "prompt",
      "mau",
      "mẫu",
    ],
  },
  {
    title: common.nav.guide,
    href: "/guide",
    icon: "guide",
    keywords: [
      "huong dan",
      "hướng dẫn",
      "guide",
      "help",
      "tro giup",
      "trợ giúp",
      "bat dau",
      "bắt đầu",
    ],
  },
]

/** Sidebar group 2 ("Quản trị"): admins only. */
export const NAV_ADMIN: NavItem[] = [
  {
    title: common.nav.aiAccounts,
    href: "/settings/ai-accounts",
    icon: "aiAccounts",
    adminOnly: true,
    keywords: ["tai khoan ai", "tài khoản ai", "chatgpt", "gemini", "gateway"],
  },
  {
    title: common.nav.prompts,
    href: "/settings/prompts",
    icon: "prompts",
    adminOnly: true,
    keywords: [
      "prompt",
      "prompt mau",
      "prompt mẫu",
      "mau",
      "mẫu",
      "bien the",
      "biến thể",
    ],
  },
  {
    title: common.nav.imageProcessing,
    href: "/settings/image-processing",
    icon: "imageProcessing",
    adminOnly: true,
    keywords: ["xu ly anh", "xử lý ảnh", "exif", "watermark", "jpg"],
  },
  {
    title: common.nav.users,
    href: "/settings/users",
    icon: "users",
    adminOnly: true,
    keywords: ["users", "nguoi dung", "người dùng", "nhan vien", "nhân viên"],
  },
  {
    title: common.nav.updates,
    href: "/settings/updates",
    icon: "updates",
    adminOnly: true,
    keywords: ["cap nhat", "cập nhật", "update", "phien ban", "phiên bản"],
  },
]

export const NAV_ACCOUNT: NavItem = {
  title: common.nav.account,
  href: "/account",
  icon: "account",
  keywords: [
    "account",
    "tai khoan",
    "tài khoản",
    "mat khau",
    "mật khẩu",
    "2fa",
  ],
}

const NO_ITEMS: NavItem[] = []

/** Items a role may see: `adminOnly` items are dropped for staff (the server still enforces the role on every route). */
function forRole(items: NavItem[], role: AppRole): NavItem[] {
  return role === "admin" ? items : items.filter((i) => !i.adminOnly)
}

export function navItemsForRole(role: AppRole): {
  main: NavItem[]
  admin: NavItem[]
} {
  return {
    main: forRole(NAV_MAIN, role),
    admin: role === "admin" ? NAV_ADMIN : NO_ITEMS,
  }
}

/** One tab of the phone bottom bar (< 768px). */
export interface BottomNavItem {
  /** short label (11-12px under the icon) */
  label: string
  href: string
  icon: NavIconKey
}

/** Fixed bottom tabs on phones, in order; the 5th tab ("Menu") is not a link and is rendered by the shell. */
export const BOTTOM_NAV_ITEMS: BottomNavItem[] = [
  { label: common.bottomNav.dashboard, href: "/", icon: "dashboard" },
  { label: common.bottomNav.studio, href: "/studio", icon: "studio" },
  { label: common.bottomNav.library, href: "/library", icon: "library" },
  { label: common.bottomNav.assets, href: "/assets", icon: "assets" },
]

/** Pages that do not fit the four bottom tabs - reachable from the "Menu" sheet on phones. */
const NAV_MAIN_OVERFLOW: NavItem[] = NAV_MAIN.filter(
  (i) => !BOTTOM_NAV_ITEMS.some((b) => b.href === i.href)
)

/**
 * Entries of the bottom bar's "Menu" sheet: pages without a bottom tab, admin pages (admins only) + the account
 * page. Staff never receive admin items (the server still enforces the role on every route).
 */
export function bottomMenuItemsForRole(role: AppRole): {
  main: NavItem[]
  admin: NavItem[]
  account: NavItem
} {
  return {
    main: forRole(NAV_MAIN_OVERFLOW, role),
    admin: role === "admin" ? NAV_ADMIN : NO_ITEMS,
    account: NAV_ACCOUNT,
  }
}

/** The Menu tab is highlighted on pages that live inside the Menu sheet (not one of the 4 direct tabs). */
export function isBottomMenuActive(
  pathname: string | null | undefined
): boolean {
  if (!pathname) return false
  return [...NAV_MAIN_OVERFLOW, ...NAV_ADMIN, NAV_ACCOUNT].some((i) =>
    isNavActive(pathname, i.href)
  )
}

const ALL_ITEMS: NavItem[] = [...NAV_MAIN, ...NAV_ADMIN, NAV_ACCOUNT]

/** Prefix a nav href is active under (its activeRoot, else the href itself). */
function activeRootOf(href: string): string {
  return ALL_ITEMS.find((i) => i.href === href)?.activeRoot ?? href
}

/** Active when the pathname equals the href or is nested under it ("/" only matches exactly). */
export function isNavActive(
  pathname: string | null | undefined,
  href: string
): boolean {
  if (!pathname) return false
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
  if (href === "/") return clean === "/"
  const root = activeRootOf(href)
  const under = (r: string) => clean === r || clean.startsWith(`${r}/`)
  if (!under(root)) return false
  // a deeper item owns its own sub-tree
  return !ALL_ITEMS.some((i) => {
    const r = i.activeRoot ?? i.href
    return r.length > root.length && r.startsWith(`${root}/`) && under(r)
  })
}

export interface Crumb {
  label: string
  /** undefined for the current page */
  href?: string
}

const SEGMENT_LABELS: Record<string, string> = {
  settings: common.nav.crumbSettings,
  new: common.nav.crumbNew,
}

/** crumbs whose path has no page of its own -> where the link goes instead */
const CRUMB_HREFS: Record<string, string> = {
  "/settings": "/settings/ai-accounts",
}

/** Label of an unknown segment under a parent path ("/library/<id>" -> "Lô ảnh"). */
const CHILD_LABELS: Record<string, string> = {
  "/library": common.nav.crumbBatch,
}

/**
 * Derives top-bar breadcrumbs from a pathname using nav labels.
 * "/settings/users" -> [Quản trị (link), Người dùng]; "/library/<id>" -> [Thư viện (link), Lô ảnh].
 * `labels` (path -> name, registered by detail pages through <BreadcrumbLabel>) names those ids instead.
 */
export function buildBreadcrumbs(
  pathname: string | null | undefined,
  labels?: Readonly<Record<string, string>>
): Crumb[] {
  if (!pathname || pathname === "/") return [{ label: common.nav.dashboard }]
  const segments = pathname.split("/").filter(Boolean)
  const crumbs: Crumb[] = []
  let acc = ""
  segments.forEach((seg, i) => {
    const parent = acc
    acc += `/${seg}`
    const nav = ALL_ITEMS.find((n) => (n.activeRoot ?? n.href) === acc)
    const label =
      nav?.title ??
      labels?.[acc] ??
      SEGMENT_LABELS[seg] ??
      CHILD_LABELS[parent] ??
      common.nav.crumbDetail
    crumbs.push({
      label,
      href:
        i < segments.length - 1
          ? (nav?.href ?? CRUMB_HREFS[acc] ?? acc)
          : undefined,
    })
  })
  return crumbs
}
