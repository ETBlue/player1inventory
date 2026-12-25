import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

/**
 * The effect filter of an item list (catalog templates plan PR N5, design
 * 10.11): the Effects axis in the filter row and the badges on the cards.
 * One list: no count line and no "Both ways" section (owner review of
 * PR #707, round 2). The same on the pantry, the cart page and the Settings
 * Items tabs.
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

  async chooseEvidence(
    level: 'Every level' | 'Systematic review or better' | 'Authorised only',
  ) {
    // The radio items of itemFilters.effects.evidence*, same file
    await this.page.getByRole('button', { name: /^Effects/ }).click()
    await this.page.getByRole('menuitemradio', { name: level }).click()
    await this.page.keyboard.press('Escape')
  }

  effectBadge(
    item: string,
    effect: string,
    direction: 'lowers' | 'raises',
    level: string,
  ): Locator {
    // The badge button of a card, aria-label "<effect>, <direction>,
    // evidence: <level>" (effects.badge.label),
    // src/components/reference/ItemEffectBadges/ItemEffectBadges.tsx. The
    // card is the nearest box with the item name <h3> and the badges.
    return this.page
      .locator('div')
      .filter({ has: this.itemName(item) })
      .filter({ has: this.page.locator('[data-effect-badges]') })
      .last()
      .getByRole('button', {
        name: `${effect}, ${direction}, evidence: ${level}`,
        exact: true,
      })
  }

  bothWaysHeading(): Locator {
    // Gone since round 2 of the owner review of PR #707: a check that it
    // stays gone
    return this.page.getByRole('heading', { name: /^Both ways/ })
  }

  itemName(name: string): Locator {
    // The item name <h3> of ItemCard (src/components/item/ItemCard/ItemCard.tsx)
    return this.page.getByRole('heading', { level: 3, name, exact: true })
  }
}
