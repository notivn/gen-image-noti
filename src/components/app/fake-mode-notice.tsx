// Banner shown on Tạo ảnh and the batch page while GATEWAY_FAKE=1, so placeholder images are never mistaken for a
// broken generation. The page decides (server env); this component only renders.
import { InformationCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { common as t } from "@/lib/i18n/vi/common"

export function FakeModeNotice() {
  return (
    <Alert>
      <HugeiconsIcon icon={InformationCircleIcon} strokeWidth={2} aria-hidden />
      <AlertTitle>{t.fakeMode.title}</AlertTitle>
      <AlertDescription>{t.fakeMode.description}</AlertDescription>
    </Alert>
  )
}
