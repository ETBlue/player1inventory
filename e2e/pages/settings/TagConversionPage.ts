import type { Locator, Page } from '@playwright/test'
import { withSteps } from '../step'
import { AddFromTemplatePage } from './AddFromTemplatePage'

/**
 * Add from template › the tag conversion step (catalog templates plan PR N4,
 * design 10.8): the section, the rows and the preview.
 */
export class TagConversionPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  /** Opens Add from template, then its Nutrients view, where the section is */
  async navigateTo() {
    const template = new AddFromTemplatePage(this.page)
    await template.navigateTo()
    await template.openNutrients()
  }

  section(): Locator {
    // <section aria-labelledby> named by addFromTemplate.convert.heading
    // (src/components/template/TemplateConvertTags/TemplateConvertTags.tsx)
    return this.page.getByRole('region', {
      name: 'Nutrients: turn your composition tags into nutrients',
    })
  }

  async reviewTags() {
    // "Review tags" (addFromTemplate.convert.review), same file
    await this.section().getByRole('button', { name: 'Review tags' }).click()
    // The step's <h2> "Composition tags" (addFromTemplate.convert.formTitle,
    // src/components/template/TagConversionForm/TagConversionForm.tsx)
    await this.page.getByRole('heading', { name: 'Composition tags' }).waitFor()
  }

  actionSelect(tagName: string): Locator {
    // aria-label "What <tag> becomes" (addFromTemplate.convert.actionLabel,
    // TagConversionForm.tsx)
    return this.page.getByRole('combobox', { name: `What ${tagName} becomes` })
  }

  async keepMyName(tagName: string) {
    // aria-label "Names for <tag>" (addFromTemplate.convert.namesLabel),
    // option "Keep my name" (addFromTemplate.convert.keepMyName),
    // TagConversionForm.tsx
    await this.page
      .getByRole('combobox', { name: `Names for ${tagName}` })
      .click()
    await this.page
      .getByRole('option', { name: 'Keep my name', exact: true })
      .click()
  }

  async openPreview() {
    // "Preview" (addFromTemplate.convert.preview), TagConversionForm.tsx
    await this.page
      .getByRole('button', { name: 'Preview', exact: true })
      .click()
    // <h2> "Preview: composition tags" (addFromTemplate.convert.previewTitle,
    // src/components/template/TagConversionPreview/TagConversionPreview.tsx)
    await this.page
      .getByRole('heading', { name: 'Preview: composition tags' })
      .waitFor()
  }

  previewRow(tagId: string): Locator {
    // data-testid "conversion-preview-<tag id>", TagConversionPreview.tsx
    return this.page.getByTestId(`conversion-preview-${tagId}`)
  }

  async confirm() {
    // "Confirm" (addFromTemplate.convert.confirm), TagConversionPreview.tsx.
    // A good Confirm goes back to the overview, where the section shows.
    await this.page
      .getByRole('button', { name: 'Confirm', exact: true })
      .click()
    await this.section().waitFor()
  }

  async back() {
    // "Back" (onboarding.templateOverview.back), both step components. In
    // #main-content: on desktop the household sidebar has a "Back" too
    await this.page
      .locator('#main-content')
      .getByRole('button', { name: 'Back', exact: true })
      .click()
  }
}
