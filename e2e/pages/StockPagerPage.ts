import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

// The item-detail Stock tab (`/items/$id/stock`) in local mode: a pager across
// every location. Chrome is rendered only when more than one location exists.
// (src/routes/items/$id/stock.tsx, src/components/item/LocationPager/LocationPager.tsx)
export class StockPagerPage {
  constructor(readonly page: Page) {
    withSteps(this)
  }

  async navigateTo(itemId: string) {
    await this.page.goto(`/items/${itemId}/stock`)
  }

  // ── Pager chrome ────────────────────────────────────────────────────────────

  getTablist(): Locator {
    // role="tablist" aria-label={t('items.detail.locationPager.label')} → "Stock by location"
    // (LocationPager.tsx:132-133)
    return this.page.getByRole('tablist', { name: 'Stock by location' })
  }

  getDot(locationName: string): Locator {
    // Each dot is role="tab", named by its location name only (since
    // 2026-12-04: the dots do not show "current" on screen, so the name does
    // not say it either; LocationPager.tsx).
    return this.getTablist().getByRole('tab', {
      name: new RegExp(`^${escapeRegExp(locationName)}$`),
    })
  }

  getPreviousButton(): Locator {
    // aria-label={t('items.detail.locationPager.previous')} → "Previous location"
    // (LocationPager.tsx:108)
    return this.page.getByRole('button', { name: 'Previous location' })
  }

  getNextButton(): Locator {
    // aria-label={t('items.detail.locationPager.next')} → "Next location"
    // (LocationPager.tsx:192)
    return this.page.getByRole('button', { name: 'Next location' })
  }

  getViewedLocationCaption(): Locator {
    // Visually hidden aria-live region: items.detail.locationPager.viewing
    // → "{{location}}: {{status}}", where the status is the same caption the
    // page shows, "Current location" or "Not current location" (LocationPager.tsx)
    return this.page.getByText(/^.+: (Not current location|Current location)$/)
  }

  getActiveHint(): Locator {
    // The caption under the viewed location's name. "Current location" when
    // standing on it, "Not current location" while viewing another page
    // (items.detail.locationPager.currentHint / .notCurrent — LocationPager.tsx).
    return this.page.getByText(/^(Not current location|Current location)$/)
  }

  async goToNext() {
    await this.getNextButton().click()
  }

  async goToPrevious() {
    await this.getPreviousButton().click()
  }

  async goToLocation(locationName: string) {
    await this.getDot(locationName).click()
  }

  // ── Page content ────────────────────────────────────────────────────────────

  getStockForm(): Locator {
    // The stocked page renders ItemForm sections={['stock']}, whose packed
    // quantity input is id="packedQuantity"
    // (src/components/item/ItemForm/ItemForm.tsx via stock.tsx StockFormPanel).
    return this.page.locator('#packedQuantity')
  }

  getStockHeading(location: string): Locator {
    // The stock section's h2: common.headingAtLocation, "At {location}
    // (only this location)", with the name of the location the pager shows
    // (src/components/item/ItemForm/ItemForm.tsx, `stockLocationName`,
    // passed by stock.tsx StockFormPanel; since 2026-12-06)
    return this.page.getByRole('heading', {
      level: 2,
      name: `At ${location} (only this location)`,
      exact: true,
    })
  }

  getNotStockedEmptyState(): Locator {
    // EmptyState title: items.detail.locationPager.notStockedTitle
    // → "Not stocked here" (stock.tsx:572-578)
    return this.page.getByText('Not stocked at this location')
  }

  getAddToLocationButton(): Locator {
    // items.detail.locationPager.addToLocation → "Add to location" (stock.tsx:585)
    return this.page.getByRole('button', { name: 'Add to location' })
  }

  getRemoveFromLocationButton(): Locator {
    // DeleteButton trigger: items.detail.locationPager.removeFromLocation
    // → "Remove from location" (stock.tsx:425, via RemoveFromLocationButton)
    return this.page.getByRole('button', { name: 'Remove from location' })
  }

  async addToLocation() {
    await this.getAddToLocationButton().click()
    // The page swaps the empty state for the stock form once the copy-on-add lands.
    await this.getStockForm().waitFor({ state: 'visible' })
  }

  // ── Remove confirmation ─────────────────────────────────────────────────────

  getRemoveDialog(): Locator {
    // DeleteButton renders an AlertDialog (role="alertdialog")
    // (src/components/shared/DeleteButton/index.tsx)
    return this.page.getByRole('alertdialog')
  }

  async openRemoveDialog() {
    await this.getRemoveFromLocationButton().click()
    await this.getRemoveDialog().waitFor({ state: 'visible' })
  }

  getAffectedCounts(): Locator {
    // items.detail.removeLocationDialog.affected — rendered only once BOTH count
    // queries resolve (stock.tsx:438-447). Format: "Inventory logs: N · Cart entries: N".
    return this.getRemoveDialog().getByText(/Inventory logs:/)
  }

  async confirmRemove() {
    // confirmLabel: items.detail.removeLocationDialog.confirm
    await this.getRemoveDialog()
      .getByRole('button', { name: /^remove$/i })
      .click()
    // Removal swaps the form for the not-stocked empty state in place — the
    // pager does not navigate away.
    await this.getNotStockedEmptyState().waitFor({ state: 'visible' })
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
