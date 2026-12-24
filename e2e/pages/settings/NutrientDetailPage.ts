import type { Locator, Page } from '@playwright/test'
import { expectSaveDone } from '../../helpers/saveDone'
import { withSteps } from '../step'

/**
 * Settings › Nutrients › one nutrient (catalog templates plan PR N3), and
 * Settings › Effects › one effect: both use ReferenceInfoTab.
 */
export class NutrientDetailPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo(ref: string) {
    await this.page.goto(`/settings/household/nutrients/${ref}`)
  }

  async navigateToEffect(ref: string) {
    await this.page.goto(`/settings/household/effects/${ref}`)
  }

  goodDirectionChoice(label: 'Lowers' | 'Raises' | 'None'): Locator {
    // GoodDirectionField: a <fieldset> with the legend "Good direction" and
    // aria-pressed buttons (reference.goodDirection,
    // src/components/reference/ReferenceInfoForm/ReferenceInfoForm.tsx)
    return this.page
      .getByRole('group', { name: 'Good direction' })
      .getByRole('button', { name: label, exact: true })
  }

  async chooseGoodDirection(label: 'Lowers' | 'Raises' | 'None') {
    await this.goodDirectionChoice(label).click()
  }

  makeVersionButton(): Locator {
    // "Make a household version" (reference.makeVersion,
    // src/components/reference/ReferenceInfoTab/ReferenceInfoTab.tsx)
    return this.page.getByRole('button', { name: 'Make a household version' })
  }

  async fillDescription(text: string) {
    // DescriptionField, id "nutrient-description", label "Description"
    // (src/components/reference/ReferenceInfoForm/ReferenceInfoForm.tsx)
    await this.page.getByLabel('Description', { exact: true }).fill(text)
  }

  async save() {
    // Top bar Save: ReferenceInfoForm portals TopBarSaveButton into the
    // layout's slot (src/components/reference/ReferenceDetailLayout)
    await this.page.getByRole('button', { name: 'Save' }).click()
    await expectSaveDone(this.page)
  }

  householdVersionRegion(): Locator {
    // ReferenceCompare: <section aria-label="Your household version">
    // (src/components/reference/ReferenceCompare/ReferenceCompare.tsx)
    return this.page.getByRole('region', { name: 'Your household version' })
  }

  async restoreBuiltIn() {
    // The restore DeleteButton, then its confirm in the alert dialog
    // (reference.restore, src/components/reference/ReferenceInfoTab)
    await this.page
      .getByRole('button', { name: 'Restore the built-in value' })
      .click()
    await this.page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Restore the built-in value' })
      .click()
  }
}
