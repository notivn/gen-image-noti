"use client"

// ADS-AGENT (not vendored): entity names for the top-bar breadcrumb of detail pages. The AppShell lives in the
// dashboard layout and only knows the pathname, so `/team/agents/<uuid>` would read "Chi tiết". A page renders
// <BreadcrumbLabel label={agent.name} /> (a Server Component may render it: the label is a plain prop) and the
// AutoBreadcrumb shows that name for the current path instead. The label is registered in a layout effect, so client
// navigations never paint "Chi tiết"; on a hard load the server HTML shows "Chi tiết" until hydration.
import * as React from "react"
import { usePathname } from "next/navigation"

type Labels = Readonly<Record<string, string>>
type SetLabel = (path: string, label: string | null) => void

const LabelsContext = React.createContext<Labels>({})
const SetLabelContext = React.createContext<SetLabel | null>(null)

/** "/runs/abc/" → "/runs/abc" (same normalisation as buildBreadcrumbs' accumulated paths) */
function normalizePath(path: string): string {
  const clean = path.split(/[?#]/)[0] ?? ""
  return clean.length > 1 ? clean.replace(/\/+$/, "") : clean
}

export function BreadcrumbLabelsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [labels, setLabels] = React.useState<Labels>({})
  const setLabel = React.useCallback<SetLabel>((path, label) => {
    setLabels((cur) => {
      if (label === null) {
        if (!(path in cur)) return cur
        const next = { ...cur }
        delete next[path]
        return next
      }
      return cur[path] === label ? cur : { ...cur, [path]: label }
    })
  }, [])
  return (
    <SetLabelContext.Provider value={setLabel}>
      <LabelsContext.Provider value={labels}>{children}</LabelsContext.Provider>
    </SetLabelContext.Provider>
  )
}

/** path → label overrides registered by the mounted pages */
export function useBreadcrumbLabels(): Labels {
  return React.useContext(LabelsContext)
}

/**
 * Names the last breadcrumb of the current page (or of `href`, e.g. a parent segment). Renders nothing; outside the
 * AppShell (no provider) it is a no-op. Long names are truncated by the breadcrumb itself.
 */
export function BreadcrumbLabel({
  label,
  href,
}: {
  label: string
  href?: string
}) {
  const setLabel = React.useContext(SetLabelContext)
  const pathname = usePathname()
  const path = normalizePath(href ?? pathname ?? "")
  const text = label.replace(/\s+/g, " ").trim()
  React.useLayoutEffect(() => {
    if (!setLabel || !path || !text) return
    setLabel(path, text)
    return () => setLabel(path, null)
  }, [setLabel, path, text])
  return null
}

/** Key under which <BreadcrumbReplace> stores the label of a whole trail (never a real path: no leading slash). */
export function replacedTrailKey(path: string): string {
  return `replace:${normalizePath(path)}`
}

/**
 * GEN-IMAGE: replaces the WHOLE trail of the current path with one label - for the 404 screen, whose URL still names
 * the page that was not found (a staff member on /settings/users must not read "Quản trị / Người dùng").
 */
export function BreadcrumbReplace({ label }: { label: string }) {
  const setLabel = React.useContext(SetLabelContext)
  const pathname = usePathname()
  const key = replacedTrailKey(pathname ?? "")
  React.useLayoutEffect(() => {
    if (!setLabel || !label) return
    setLabel(key, label)
    return () => setLabel(key, null)
  }, [setLabel, key, label])
  return null
}
