"use client"

import { Copy01Icon, RefreshIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useCopy } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { common } from "@/lib/i18n/vi/common"
import { users as tUsers } from "@/lib/i18n/vi/users"
import { generateTempPassword } from "@/lib/schemas/users"

/**
 * Visible temp-password input with "Tạo ngẫu nhiên" + copy buttons (admin sets it, then hands it over).
 * Desktop: both inside the field. Phones: only the copy icon stays inside (40px touch target) so the whole password
 * stays readable, and "Tạo ngẫu nhiên" is a labelled button under the field - the hint names the same button.
 */
export function TempPasswordField({
  id,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  invalid?: boolean
  describedBy?: string
}) {
  const { copy } = useCopy()
  const regenerate = () => onChange(generateTempPassword())
  return (
    <div className="flex flex-col gap-2">
      <InputGroup className="h-10 pointer-coarse:h-12">
        <InputGroupInput
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="new-password"
          spellCheck={false}
          autoCapitalize="off"
          className="text-sm md:text-sm"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          data-1p-ignore
          data-lpignore="true"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="xs"
            className="hidden sm:flex pointer-coarse:h-10"
            onClick={regenerate}
          >
            <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} aria-hidden />
            {tUsers.create.generate}
          </InputGroupButton>
          <InputGroupButton
            size="icon-sm"
            className="pointer-coarse:size-10"
            aria-label={`${common.copy}: ${tUsers.create.password}`}
            title={common.copy}
            disabled={!value}
            onClick={() => void copy(value)}
          >
            <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <Button
        type="button"
        variant="outline"
        className="h-10 w-fit sm:hidden"
        onClick={regenerate}
      >
        <HugeiconsIcon
          icon={RefreshIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {tUsers.create.generate}
      </Button>
    </div>
  )
}
