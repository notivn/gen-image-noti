// Shared next/font instances. Imported by both the root layout and global-error so the font CSS is one
// chunk (a second Inter() call would emit a duplicate stylesheet that every page preloads unused).
import { Geist_Mono, Inter } from "next/font/google"

export const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-sans",
  display: "swap",
})

// ADS-AGENT (v0.8.2, owner: code shown in a real code font everywhere): when Geist Mono cannot be loaded the default
// generated fallback is a size-adjusted ARIAL (proportional) - code then looked like body text. Fall back to system
// monospace fonts instead.
export const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  adjustFontFallback: false,
  fallback: [
    "ui-monospace",
    "SFMono-Regular",
    "Menlo",
    "Consolas",
    "Liberation Mono",
    "monospace",
  ],
})
