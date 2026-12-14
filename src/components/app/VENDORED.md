# Vendored UI (noti.vn design system)

Source: the noti.vn design system shared by the author's other noti.vn apps · copied 2026-12-09 (Giai đoạn 0, foundation).
Rule: the vendored code is the source of truth for the noti.vn look (`.agents/references/noti-design-system.md`).
Do not redraw; prefer changing the call site. A forced change to a vendored file is marked `// GEN-IMAGE: reason`
in the code and listed below. Files not listed here are byte-identical to the source.

## Design system, layout, theme (verbatim)

| Our path | Notes |
|---|---|
| `src/app/globals.css`, `src/app/fonts.ts` | verbatim |
| `src/app/layout.tsx` | GEN-IMAGE: renders `AppToaster` (`src/components/app/app-toaster.tsx`) instead of `<Toaster position="bottom-center" />`. |
| `src/app/error.tsx`, `src/app/global-error.tsx`, `src/app/not-found.tsx` | verbatim; text comes from `src/lib/i18n/vi/common.ts` (product name "Gen Image by noti.vn") |
| `src/components/theme-provider.tsx` | verbatim |
| `src/components/ui/*.tsx` (43 files) | verbatim (compact density of `card`, `field`, `select` included) |
| `src/hooks/use-mobile.ts` | verbatim |
| `public/brand/*.png` | verbatim (noti.vn logo, favicon) |
| `components.json`, `.prettierrc`, `.gitattributes`, `postcss.config.mjs` | verbatim |

Removed on purpose: `src/components/ui/chart.tsx` (needs `recharts`, no chart in this app).

## `src/components/app/*`

| File | Change |
|---|---|
| `app-shell.tsx` | GEN-IMAGE: no system notices, legal links, feedback button, page guide, stop-all, approvals badge (features this app does not have). Nav = Tổng quan, Tạo ảnh, Thư viện, Kho + group Quản trị (from `src/lib/nav.ts`). GEN-IMAGE: a page can replace the whole breadcrumb trail (`BreadcrumbReplace`, used by the dashboard 404). |
| `bottom-nav.tsx` | GEN-IMAGE: tabs Tổng quan · Tạo ảnh · Thư viện · Kho · Menu; Menu sheet without legal links / guide; sheet groups "Quản trị" and "Tài khoản của bạn" separately; theme radios use roving tabindex. |
| `nav.ts` | re-export of `src/lib/nav.ts` (comment only). |
| `nav-icons.ts` | GEN-IMAGE: icon set of this app's nav (names verified in `@hugeicons/core-free-icons` 4.3.5). |
| `status.ts` | GEN-IMAGE: status kinds `batch`, `item`, `aiAccount` (types from `src/server/db/enums.ts`, type-only import); labels in `common.status`. |
| `types.ts` | GEN-IMAGE: `AppRole` re-exported from `src/lib/nav.ts`. |
| `index.ts` | GEN-IMAGE: exports of the modules not vendored here removed. |
| `transparency.ts` | GEN-IMAGE: storage key / event `gen-image:transparency`. |
| `segmented-control.tsx` | GEN-IMAGE: options are `pointer-coarse:min-h-10` (40px touch target). |
| `command-palette.tsx` | GEN-IMAGE: desktop palette uses `Dialog` + `DialogContent` with the sr-only title inside the content, so the heading is not in the a11y tree while closed. |
| `confirm-dialog.tsx` | GEN-IMAGE: confirm button is `default` (destructive styling only when `destructive`); never `brand`, so a page keeps exactly one brand button. |
| `reauth-dialog.tsx` | GEN-IMAGE: submit `default`/`destructive` (not `brand`); wrong-password error shown once (field only); Cancel resets the form; network error = `common.networkError`. |
| `breadcrumb-label.tsx` | GEN-IMAGE: `BreadcrumbReplace` + `replacedTrailKey` to replace the whole trail. |
| `app-toaster.tsx` | GEN-IMAGE (new file): toasts at the top on phones (< 768px) so they never cover the bottom nav or sticky save bars; bottom-center on larger screens. |
| `panel.tsx` | GEN-IMAGE (new file): `Panel` / `PanelHeader` / `PanelRow` / `Inspector` - the Tạo ảnh card language (header strip, slot rows, sticky inspector with the action bar) shared by every dashboard page. |
| `brand-logo.tsx`, `page-header.tsx`, `select-all-row.tsx`, `tone-badge.tsx` | comments only (no em dash, no wording of the source app). |

Not vendored (features of the source app absent here): `legal-links`, `kpi-card`, `feedback-button`, `page-guide`,
`guide-state`, `filter-bar`, `notices`, `stop-all`, live approvals, chat / agent widgets.

## Other files ported from the same source

| Our path | Change |
|---|---|
| `src/hooks/use-now.ts` | comments only |
| `src/app/(auth)/**` | Telegram login, onboarding redirect and wording of the source app removed; `backup-codes.tsx` GEN-IMAGE: download name `gen-image-ma-du-phong.txt` |
| `src/app/(dashboard)/account/*` | Zalo links and notification preferences cards removed; activity labels from `account.activity.actions` |
| `src/app/(dashboard)/settings/users/*` | moved from `/users`; no Telegram / Zalo / approvals / sessions sheet / delete |
| `src/lib/format-ip.ts` (+ test), `src/lib/update-types.ts`, `src/lib/version.ts` | verbatim / comments; `APP_VERSION` from `package.json` |
| `eslint.config.mjs`, `next.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `scripts/e2e-env.mjs`, `docker-compose.dev.yml`, `drizzle.config.ts` | adapted (import boundaries of AGENTS.md rule 7, DB names `gen_image_test` / `gen_image_e2e`, port 3100 / e2e 3290, no mocks of the source app's integrations) |
