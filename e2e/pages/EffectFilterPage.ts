import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

/**
 * The effect filter of an item list (catalog templates plan PR N5, design
 * 10.11): the Effects axis in the filter row, the count line under it, and
 * the "Both ways" section at the end of the list. The same on the pantry,
 * the cart page and the Settings Items tabs.
 */
export class EffectFilterPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async openFilters() {
    // aria-label "Toggle filters" (itemListToolbar.toggleFilters),
    // src/components/item/ItemListToolbar/ItemListToolbar.tsx
    await this.page.getByRole('button', { name: 'Toggle filters' }).click()
  }

  async pickEffect(effect: string, direction: 'lowers' | 'raises') {
    // The trigger "Effects" (itemFilters.effects.label) and the choice
    // "<effect>, <direction>" (itemFilters.effects.choice),
    // src/components/reference/EffectFilterDropdown/EffectFilterDropdown.tsx
    await this.page.getByRole('button', { name: 'Effects' }).click()
    await this.page
      .getByRole('menuitemcheckbox', { name: `${effect}, ${direction}` })
      .click()
    await this.page.keyboard.press('Escape')
  }

  async openEffectsMenu() {
    // The trigger "Effects" (itemFilters.effects.label), same file
    await this.page.getByRole('button', { name: /^Effects/ }).click()
  }

  effectChoice(effect: string, direction: 'lowers' | 'raises', count: number) {
    // A choice with its count: "<effect>, <direction>, <n> items"
    // (itemFilters.effects.choiceCount), same file
    return this.page.getByRole('menuitemcheckbox', {
      name: `${effect}, ${direction}, ${count} ${count === 1 ? 'item' : 'items'}`,
      exact: true,
    })
  }

  async openBothWaysLine() {
    // The card's info bubble "Which nutrients lower it and which raise it"
    // (effects.bothWays.cardLabel),
    // src/components/reference/ItemEffectBadges/ItemEffectBadges.tsx
    await this.bothWaysSection()
      .getByRole('button', {
        name: 'Which nutrients lower it and which raise it',
      })
      .click()
  }

  async chooseEvidence(
    level: 'Every level' | 'Systematic review or better' | 'Authorised only',
  ) {
    // The radio items of itemFilters.effects.evidence*, same file
    await this.page.getByRole('button', { name: /^Effects/ }).click()
    await this.page.getByRole('menuitemradio', { name: level }).click()
    await this.page.keyboard.press('Escape')
  }

  bothWaysHeading(): Locator {
    // The <h2> of effects.bothWays.heading*,
    // src/components/reference/EffectBothWaysSection/EffectBothWaysSection.tsx
    return this.page.getByRole('heading', { level: 2, name: /^Both ways:/ })
  }

  bothWaysSection(): Locator {
    // <section aria-labelledby> named by that heading, same file
    return this.page.getByRole('region', { name: /^Both ways:/ })
  }

  summary(): Locator {
    // data-effect-summary, the count line,
    // src/components/reference/EffectFilterSummary/EffectFilterSummary.tsx
    return this.page.locator('[data-effect-summary]')
  }

  itemName(name: string): Locator {
    // The item name <h3> of ItemCard (src/components/item/ItemCard/ItemCard.tsx)
    return this.page.getByRole('heading', { level: 3, name, exact: true })
  }
}
