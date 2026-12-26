import { expect, type Locator, type Page } from '@playwright/test'
import { SEVERAL_ROUND_TRIPS_MS } from '../../helpers/timeouts'
import { withSteps } from '../step'

/**
 * Settings › Add from template: the overview menu (owner decision
 * 2026-12-25). Items, Vendors, Emergency packs and Nutrients are rows; each
 * opens its own view.
 */
export class AddFromTemplatePage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo() {
    await this.page.goto('/settings/household/template')
  }

  row(label: 'Emergency packs' | 'Nutrients'): Locator {
    // A `moreRows` button: its label (addFromTemplate.pack.heading or
    // addFromTemplate.views.nutrients), then its summary
    // (src/components/onboarding/TemplateOverview/TemplateOverview.tsx)
    return this.page.getByRole('button', { name: new RegExp(`^${label}`) })
  }

  async openEmergencyPacks() {
    await this.row('Emergency packs').click()
    // The view's <h2> (TemplateSectionView, title addFromTemplate.pack.heading,
    // src/components/template/TemplateSectionView/TemplateSectionView.tsx)
    await this.page.getByRole('heading', { name: 'Emergency packs' }).waitFor()
  }

  async openNutrients() {
    await this.row('Nutrients').click()
    // The view's <h2> (addFromTemplate.views.nutrients), same file
    await this.page
      .getByRole('heading', { name: 'Nutrients', exact: true })
      .waitFor()
  }

  async back() {
    // "Back" (onboarding.templateOverview.back), TemplateSectionView.tsx.
    // The page toolbar has a "Back" too (aria-label common.goBack,
    // routes/settings/household/template.tsx), which leaves the page; the
    // view's own Back comes after it in the page
    await this.page
      .getByRole('button', { name: 'Back', exact: true })
      .last()
      .click()
  }

  /**
   * Press Add on the preview, then wait until the add is done: the
   * "Added from the template" heading (addFromTemplate.doneTitle,
   * src/components/template/TemplateProgress/TemplateProgress.tsx) replaces
   * the "Adding from the template" progress bar. The add runs several
   * writes one after another (src/hooks/useAddFromTemplate.ts), so it waits
   * `SEVERAL_ROUND_TRIPS_MS`, not the 5 s default.
   */
  async addAndWaitUntilDone() {
    // The preview's "Add" (addFromTemplate.add)
    await this.page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(
      this.page.getByRole('heading', { name: 'Added from the template' }),
    ).toBeVisible({ timeout: SEVERAL_ROUND_TRIPS_MS })
  }
}
