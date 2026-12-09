// Server actions + sample backgrounds of the logo preset pages (props of the client editor / list).
import type { LogoPresetActions } from "@/components/assets/types"
import type { LogoSamples } from "@/components/assets/logo-preset-editor"
import { LOGO_SAMPLE_ASPECTS } from "@/lib/schemas/assets"
import {
  createLogoPresetAction,
  deleteLogoPresetAction,
  renderLogoPreviewAction,
  setDefaultLogoPresetAction,
  updateLogoPresetAction,
} from "@/server/actions/assets"
import { logoSampleDataUrl, logoSampleSvg } from "@/server/image/logo-preview"

export const logoPresetActions: LogoPresetActions = {
  create: createLogoPresetAction,
  update: updateLogoPresetAction,
  setDefault: setDefaultLogoPresetAction,
  remove: deleteLogoPresetAction,
  preview: renderLogoPreviewAction,
}

/** Sample photos of the preview (SVG data URLs; the server renders the same SVG for "Xem ảnh thật"). */
export function logoSamples(): LogoSamples {
  return Object.fromEntries(
    LOGO_SAMPLE_ASPECTS.map((a) => {
      const { width, height } = logoSampleSvg(a)
      return [a, { src: logoSampleDataUrl(a), width, height }]
    })
  ) as LogoSamples
}
