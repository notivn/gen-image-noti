// Where the logo sits on a preview, in percent of the image box: the SAME integer rect the server compositor uses
// (computeLogoRect on the real image size), so the preview matches the exported file. Pure.
import { computeLogoRect, type LogoPlacement } from "@/lib/logo-grid"

export interface OverlayBox {
  left: string
  top: string
  width: string
  height: string
}

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(4)}%`

export function logoOverlayBox(
  image: { width: number; height: number },
  logo: { width: number; height: number },
  placement: LogoPlacement
): OverlayBox | null {
  if (image.width <= 0 || image.height <= 0) return null
  if (placement.opacity <= 0) return null
  const rect = computeLogoRect(image.width, image.height, {
    row: placement.row,
    col: placement.col,
    x: placement.x,
    y: placement.y,
    scale: placement.scale,
    padding: placement.padding,
    logoW: Math.max(1, logo.width),
    logoH: Math.max(1, logo.height),
  })
  return {
    left: pct(rect.left, image.width),
    top: pct(rect.top, image.height),
    width: pct(rect.width, image.width),
    height: pct(rect.height, image.height),
  }
}
