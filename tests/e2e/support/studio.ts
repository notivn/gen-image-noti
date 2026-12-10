// /studio helpers: the add-on slots ("Prompt mẫu", "Nhân vật", "Ảnh nền") open their picker in a dialog.
import { expect, type Locator, type Page } from "@playwright/test"

/** the slot button of an add-on; its name starts with "<label>:" */
export function slot(page: Page, label: string): Locator {
  return page.getByRole("button", { name: new RegExp(`^${label}:`) })
}

/** Open the picker dialog of an add-on (retries: a click before hydration does nothing). */
export async function openPicker(page: Page, label: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name: label })
  await expect(async () => {
    if (!(await dialog.isVisible())) await slot(page, label).click()
    await expect(dialog).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
  return dialog
}
