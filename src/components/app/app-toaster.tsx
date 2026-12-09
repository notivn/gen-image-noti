"use client"

// GEN-IMAGE: the app's toast region. Desktop / tablet: bottom-center (design system). Phones (< 768px): top-center,
// under the notch - at the bottom a toast covered the sticky action bars ("Tạo N ảnh", "Lưu mẫu logo") and the
// actions of bottom-sheet dialogs (e.g. "Sao chép thông tin đăng nhập" after creating a user).
import * as React from "react"

import { Toaster } from "@/components/ui/sonner"

const PHONE_QUERY = "(max-width: 767px)"

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(PHONE_QUERY)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

function useIsPhone(): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false
  )
}

const TOP_OFFSET = {
  top: "calc(env(safe-area-inset-top, 0px) + 8px)",
  left: 12,
  right: 12,
}

export function AppToaster() {
  const phone = useIsPhone()
  return phone ? (
    <Toaster
      position="top-center"
      richColors
      offset={TOP_OFFSET}
      mobileOffset={TOP_OFFSET}
    />
  ) : (
    <Toaster position="bottom-center" richColors />
  )
}
