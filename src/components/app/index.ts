// Shared app components (vendored from Ads-Agent-Simple v0.19.0 9b85898 - see VENDORED.md; design:
// .agents/references/noti-design-system.md). GEN-IMAGE: exports of the modules not vendored here removed.
export { AppShell, type AppShellProps, type AppUser } from "./app-shell"
export { AppVersionProvider, useAppVersion } from "./app-version"
export {
  BrandLogo,
  BrandMark,
  BrandWordmark,
  type BrandLogoProps,
  type BrandMarkProps,
  type BrandWordmarkProps,
} from "./brand-logo"
export {
  CommandPalette,
  type CommandPaletteGroup,
  type CommandPaletteItem,
  type CommandPaletteProps,
} from "./command-palette"
export { ConfirmDialog, type ConfirmDialogProps } from "./confirm-dialog"
export {
  ContextualSaveBar,
  type ContextualSaveBarProps,
} from "./contextual-save-bar"
export { CopyField, type CopyFieldProps } from "./copy-field"
export {
  createDataTableColumnHelper,
  DataTable,
  dataTableFeatures,
  type DataTableColumnDef,
  type DataTableColumnMeta,
  type DataTableFeatures,
  type DataTableProps,
  type DataTableRow,
  type DataTableServerPagination,
  type RowSelectionState,
  type SortingState,
} from "./data-table"
export { EmptyState, type EmptyStateProps } from "./empty-state"
export {
  GlassCard,
  GlassCardDescription,
  GlassCardHeader,
  GlassCardTitle,
  type GlassCardProps,
} from "./glass-card"
export { BottomNav } from "./bottom-nav"
export {
  BOTTOM_NAV_ITEMS,
  bottomMenuItemsForRole,
  buildBreadcrumbs,
  isBottomMenuActive,
  isNavActive,
  NAV_ACCOUNT,
  NAV_ADMIN,
  NAV_MAIN,
  navItemsForRole,
  type AppRole,
  type BottomNavItem,
  type Crumb,
  type NavIconKey,
  type NavItem,
} from "./nav"
export { NAV_ICONS } from "./nav-icons"
export {
  PageHeader,
  type PageHeaderAction,
  type PageHeaderProps,
} from "./page-header"
export { RelativeTime, type RelativeTimeProps } from "./relative-time"
export { ReauthDialog, type ReauthDialogTexts } from "./reauth-dialog"
export {
  EMPTY_REAUTH,
  ReauthFields,
  reauthComplete,
  reauthPayload,
  type ReauthValues,
} from "./reauth-fields"
export { SecretInput, type SecretInputProps } from "./secret-input"
export {
  getStatusMeta,
  statusValues,
  type StatusKind,
  type StatusKindMap,
  type StatusMeta,
  type StatusTone,
} from "./status"
export {
  STATUS_TONE_CLASSES,
  StatusBadge,
  type StatusBadgeProps,
} from "./status-badge"
export { ToneBadge } from "./tone-badge"
export { Stepper, type StepperProps, type StepperStep } from "./stepper"
export { BreadcrumbLabel } from "./breadcrumb-label"
export { SelectAllRow } from "./select-all-row"
export { SegmentedControl } from "./segmented-control"
export { UrlCopyBox } from "./url-copy-box"
export { THEME_OPTIONS, ThemeMenuItems, ThemeToggle } from "./theme-toggle"
export {
  TRANSPARENCY_INIT_SCRIPT,
  TRANSPARENCY_STORAGE_KEY,
} from "./transparency"
export { TransparencyScript } from "./transparency-script"
export { InlineScript, ssrOnlyScriptType } from "./inline-script"
export {
  TransparencyMenuItem,
  TransparencyToggle,
  useReducedTransparency,
  useTransparencySync,
  type TransparencyToggleProps,
} from "./transparency-toggle"
export { useCopy } from "./use-copy"
export {
  initials,
  SidebarUserMenu,
  TopBarUserMenu,
  type SignOutProps,
} from "./user-menu"
export {
  Inspector,
  InspectorBar,
  Panel,
  PanelFooter,
  PanelHeader,
  PanelRow,
  PanelSkeleton,
  type PanelProps,
} from "./panel"
export {
  FieldGrid,
  InlineField,
  SwitchGrid,
  SwitchTile,
  UnitInput,
} from "./form-layout"
