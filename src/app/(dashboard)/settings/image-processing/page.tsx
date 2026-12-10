// Xử lý ảnh (/settings/image-processing, admin): post-processing options stored in app_settings.image_processing.
import type { Metadata } from "next"

import { PageHeader } from "@/components/app"
import { settings } from "@/lib/i18n/vi/settings"
import { saveImageProcessingAction } from "@/server/actions/settings"
import { requireAdmin } from "@/server/auth/session"
import { probeRaiwGpu } from "@/server/gateways/raiw"
import { PHONE_DEVICE_OPTIONS } from "@/server/image/exif/camera-profiles"
import { getSetting } from "@/server/settings/app-settings"

import { ImageProcessingForm } from "./image-processing-form"

const t = settings.imageProcessing

export const metadata: Metadata = { title: t.metaTitle }

export default async function ImageProcessingPage() {
  await requireAdmin()
  const [s, gpu] = await Promise.all([
    getSetting("image_processing"),
    probeRaiwGpu(),
  ])
  return (
    <div className="flex w-full flex-col">
      <PageHeader title={t.title} description={t.description} />
      <ImageProcessingForm
        action={saveImageProcessingAction}
        initial={{
          jpgQuality: s.jpgQuality,
          keepMaster: s.keepMaster,
          watermarkRemoval: s.watermarkRemoval,
          synthidRemoval: s.synthidRemoval,
          exifDaysBack: s.exifDaysBack,
          maxUploadEdge: s.maxUploadEdge,
          retentionDays: s.retentionDays,
          phoneDevices: s.phoneDevices,
        }}
        deviceOptions={PHONE_DEVICE_OPTIONS.map((o) => ({ ...o }))}
        synthidGpu={gpu}
      />
    </div>
  )
}
