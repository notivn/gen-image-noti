// One block of the Studio form: the shared Panel (header strip with title + one-line hint, padded body).
import * as React from "react"

import { Panel } from "@/components/app/panel"

export function FormSection({
  id,
  title,
  hint,
  aside,
  children,
  className,
  bodyClassName,
}: {
  id?: string
  title: string
  hint?: React.ReactNode
  /** right side of the header (e.g. "Đã tô đồ vật") */
  aside?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <Panel
      id={id}
      title={title}
      hint={hint}
      aside={aside}
      className={className}
      bodyClassName={bodyClassName}
    >
      {children}
    </Panel>
  )
}
