import { expect, type Locator, type Page } from '@playwright/test'
import { withSteps } from '../step'

export class TagDetailPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo(id: string) {
    await this.page.goto(`/settings/household/tags/${id}`)
  }

  async navigateToItems(id: string) {
    await this.page.goto(`/settings/household/tags/${id}/items`)
  }

  async fillName(name: string) {
    // Label htmlFor="tag-name" (src/routes/settings/household/tags/$id/index.tsx:119)
    await this.page.getByLabel('Name', { exact: true }).fill(name)
  }

  async selectType(typeName: string) {
    // Label htmlFor="tag-type" (src/routes/settings/household/tags/$id/index.tsx:93)
    await this.page.getByLabel('Tag Type').click()
    await this.page.getByRole('option', { name: typeName }).click()
  }

  async clickSave() {
    await this.page.getByRole('button', { name: 'Save' }).click()
  }

  saveButton(): Locator {
    // The Info tab's Save, in the top bar since issue #540
    // (TopBarSaveButton, aria-label "Save")
    return this.page.getByRole('button', { name: 'Save' })
  }

  /**
   * Save is off and not spinning: the save is done and nothing is unsaved.
   * The spinner check matters: a running save turns Save off too.
   */
  async expectSaveDone() {
    const save = this.saveButton()
    await expect(save.locator('.animate-spin')).toHaveCount(0)
    await expect(save).toBeDisabled()
  }

  getItemCheckbox(name: string): Locator {
    // Unchecked: aria-label="Add {name}" (src/components/item/ItemCard/index.tsx:143)
    return this.page.getByLabel(`Add ${name}`)
  }

  getAssignedItemCheckbox(name: string): Locator {
    // Checked: aria-label="Remove {name}" (src/components/item/ItemCard/index.tsx:143)
    return this.page.getByLabel(`Remove ${name}`)
  }

  async toggleItem(name: string) {
    const addCheckbox = this.page.getByLabel(`Add ${name}`)
    const removeCheckbox = this.page.getByLabel(`Remove ${name}`)
    const isAdd = await addCheckbox.isVisible()
    if (isAdd) {
      await addCheckbox.click()
    } else {
      await removeCheckbox.click()
    }
  }
}
