import type { Locator, Page } from '@playwright/test'
import { expectSaveDone } from '../../helpers/saveDone'
import { withSteps } from '../step'

export class RecipeDetailPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo(id: string) {
    await this.page.goto(`/settings/household/recipes/${id}`)
  }

  async navigateToItems(id: string) {
    await this.page.goto(`/settings/household/recipes/${id}/items`)
  }

  async fillName(name: string) {
    // Name input: label htmlFor="recipe-name" (src/components/recipe/RecipeNameForm/index.tsx:29)
    await this.page.getByLabel('Name', { exact: true }).fill(name)
  }

  async clickSave() {
    // Top bar Save: RecipeInfoForm portals TopBarSaveButton into the layout's
    // slot (src/routes/settings/household/recipes/$id.tsx, issue #540)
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
   * The Items tab's top bar Save, then wait until it is done. A tick or an
   * amount changes only the draft (location items tab plan, task W4.1).
   * TopBarSaveButton, aria-label "Save"
   * (src/routes/settings/household/recipes/$id/items.tsx).
   */
  async saveItems() {
    await this.page.getByRole('button', { name: 'Save' }).click()
    await expectSaveDone(this.page)
  }

  async toggleItem(name: string) {
    // Click whichever checkbox state is currently showing
    const addCheckbox = this.page.getByLabel(`Add ${name}`)
    const removeCheckbox = this.page.getByLabel(`Remove ${name}`)
    const isAdd = await addCheckbox.isVisible()
    if (isAdd) {
      await addCheckbox.click()
    } else {
      await removeCheckbox.click()
    }
  }

  async clickIncreaseAmount(name: string) {
    // aria-label="Increase quantity of {name}" (src/components/item/ItemCard/index.tsx:173)
    await this.page
      .getByRole('button', { name: `Increase quantity of ${name}` })
      .click()
  }

  async clickDecreaseAmount(name: string) {
    // aria-label="Decrease quantity of {name}" (src/components/item/ItemCard/index.tsx:157)
    await this.page
      .getByRole('button', { name: `Decrease quantity of ${name}` })
      .click()
  }

  getAmountDisplay(name: string): Locator {
    // The <span> showing controlAmount and its unit ("2 pack") between the
    // ± buttons (src/components/item/ItemCard/ItemCard.tsx), scoped to the row
    return this.page
      .getByRole('button', { name: `Decrease quantity of ${name}` })
      .locator('xpath=following-sibling::span[1]')
  }
}
