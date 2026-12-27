import { expect, type Locator, type Page } from '@playwright/test'
import { SEVERAL_ROUND_TRIPS_MS } from '../helpers/timeouts'
import { withSteps } from './step'

export class ShoppingPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo() {
    // networkidle ensures initial GraphQL queries (allCarts, items) have resolved
    // before any interaction, preventing clicks on an uninitialized cart
    await this.page.goto('/shopping', { waitUntil: 'networkidle' })
  }

  async navigateToVendorCart(vendorId: string) {
    // Navigate directly to a vendor's cart page
    // vendorId: use 'no-vendor' for items with no vendor assigned
    await this.page.goto(`/shopping/${vendorId}`, { waitUntil: 'networkidle' })
  }

  getVendorCartCard(vendorName: string): Locator {
    // VendorCartCard renders vendor name as a button
    // (src/routes/shopping/index.tsx: VendorCartCard onClick triggers navigation)
    return this.page.getByRole('button', { name: vendorName })
  }

  async clickVendorCartCard(vendorName: string) {
    await this.getVendorCartCard(vendorName).click()
    await this.page.waitForURL(/\/shopping\/.+/)
  }

  async clickBack() {
    // Back button on vendor cart page: aria-label="Go back"
    await this.page.getByRole('button', { name: 'Go back' }).click()
    await this.page.waitForURL(/\/shopping(\?|$)/)
  }

  getItemCard(name: string): Locator {
    // ItemCard renders item name as <h3> (same pattern as PantryPage)
    return this.page.getByRole('heading', { name, level: 3 })
  }

  getItemCheckbox(name: string): Locator {
    // Checkbox aria-label is "Add {name}" when unchecked (pending section)
    // (src/components/item/ItemCard/index.tsx: aria-label computed from isChecked)
    return this.page.getByLabel(`Add ${name}`)
  }

  async addItemToCart(name: string) {
    // Ticking adds 1 pack at once, with no dialog
    // (src/routes/shopping/$vendorId.tsx, handleToggleCart; since 2026-11-30).
    // The box stays disabled until the cart and the location rights have
    // loaded (`!cart || !canEditHere` in the same file): several queries, so
    // wait for it with `SEVERAL_ROUND_TRIPS_MS`, not the 5 s default.
    const checkbox = this.getItemCheckbox(name)
    await expect(checkbox).toBeEnabled({ timeout: SEVERAL_ROUND_TRIPS_MS })
    await checkbox.click()
    // Wait for the mutation to complete: checkbox flips to "Remove {name}" once item is in cart
    await this.page.getByLabel(`Remove ${name}`).waitFor({ state: 'visible' })
  }

  getAmountButton(name: string): Locator {
    // The one amount button on a cart row. It shows only the amount; the
    // unit is in its name: aria-label="Edit amount of {name}: {amount} {unit}"
    // (src/components/item/ItemCard/ItemCard.tsx, onAmountEdit)
    return this.page.getByRole('button', {
      name: new RegExp(`^Edit amount of ${name}: `),
    })
  }

  getAmountDialog(): Locator {
    // CartAmountDialog (src/components/shopping/CartAmountDialog): a Radix
    // Dialog titled "Item in cart"; the item name is in its body. It opens
    // only from the amount button of a row in the cart
    return this.page.getByRole('dialog')
  }

  getAmountField(): Locator {
    // aria-label "Buy ({unit})" (shopping.amountDialog.amountLabel)
    return this.getAmountDialog().getByRole('spinbutton', { name: /^Buy/ })
  }

  async setItemAmount(name: string, amount: number) {
    await this.getAmountButton(name).click()
    await this.fillAmount(amount)
    await this.saveAmount()
  }

  getIncreaseAmountButton(): Locator {
    // The + of the dialog's QuantityStepper: aria-label "Increase amount"
    // (shopping.amountDialog.increase). It has the focus when the dialog opens
    return this.getAmountDialog().getByRole('button', {
      name: 'Increase amount',
    })
  }

  async fillAmount(amount: number) {
    await this.getAmountField().fill(String(amount))
  }

  async saveAmount() {
    await this.getAmountDialog().getByRole('button', { name: 'Save' }).click()
    // The dialog closes once the one write has landed
    await this.getAmountDialog().waitFor({ state: 'hidden' })
  }

  getNotStockedHereDivider(): Locator {
    // ListSectionDivider carrying t('common.notStockedHere') — "{{count}} not
    // stocked here"; separates vendors with something stocked in the active
    // location from those with nothing (src/routes/shopping/index.tsx:288-292)
    return this.page.getByText(/\d+ not stocked at /)
  }

  async clickDone() {
    // Toolbar "Done" button — visible when cart has items
    // Text: "Done" with Check icon (src/routes/shopping/$vendorId.tsx)
    await this.page.getByRole('button', { name: 'Done' }).click()
  }

  async confirmCheckout() {
    // Checkout dialog title: "Complete shopping trip?"
    // Confirm button text: "Confirm" scoped inside alertdialog
    await this.page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Confirm' })
      .click()
  }

  async searchInCart(vendorId: string, query: string) {
    // The cart page reads its search from ?q= (useUrlSearchAndFilters), and
    // ItemListToolbar opens the search row whenever it is non-empty — far more
    // robust than driving the collapse toggle.
    await this.page.goto(
      `/shopping/${vendorId}?q=${encodeURIComponent(query)}`,
      { waitUntil: 'networkidle' },
    )
  }

  getNotInThisListDivider(): Locator {
    // ListSectionDivider carrying t('common.notInThisList') — "{{count}} not in
    // this list"; ItemSearchTail's in-location section
    // (src/components/item/ItemSearchTail/ItemSearchTail.tsx)
    return this.page.getByText(/\d+ not in this list/)
  }

  getTailActionButton(action: string, itemName: string): Locator {
    // Every row's button carries the same visible label, so the accessible
    // name is t('items.searchTail.rowAction') = "{{action}}: {{name}}"
    // (src/components/item/ItemSearchTail/ItemSearchTail.tsx)
    return this.page.getByRole('button', { name: `${action}: ${itemName}` })
  }

  getCreateItemButton(): Locator {
    // aria-label={t('itemListToolbar.createItem')} — "Create item"
    // (src/components/item/ItemListToolbar/ItemListToolbar.tsx)
    return this.page.getByRole('button', { name: 'Create item' })
  }
}
