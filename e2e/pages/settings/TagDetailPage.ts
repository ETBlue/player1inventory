import type { Locator, Page } from '@playwright/test'
import { expectSaveDone } from '../../helpers/saveDone'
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

  /** Save is off and not spinning, in one check (`helpers/saveDone.ts`). */
  async expectSaveDone() {
    await expectSaveDone(this.page)
  }

  getItemCheckbox(name: string): Locator {
    // Unchecked: aria-label="Add {name}" (src/components/item/ItemCard/index.tsx:143)
    return this.page.getByLabel(`Add ${name}`)
  }

  getAssignedItemCheckbox(name: string): Locator {
    // Checked: aria-label="Remove {name}" (src/components/item/ItemCard/index.tsx:143)
    return this.page.getByLabel(`Remove ${name}`)
  }

  /**
   * The Items tab's top bar Save, then wait until it is done. A tick changes
   * only the draft (location items tab plan, task W3.2). TopBarSaveButton,
   * aria-label "Save" (src/routes/settings/household/tags/$id/items.tsx).
   */
  async saveItems() {
    await this.page.getByRole('button', { name: 'Save' }).click()
    await expectSaveDone(this.page)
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
