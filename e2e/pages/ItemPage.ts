import { expect, type Locator, type Page } from '@playwright/test'
import { withSteps } from './step'

type ManageKind = 'tags' | 'vendors' | 'recipes'

const MANAGE_LINK_NAMES: Record<ManageKind, string> = {
  tags: 'Manage tags',
  vendors: 'Manage vendors',
  recipes: 'Manage recipes',
}

export class ItemPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async fillName(name: string) {
    // In the NewItemDialog the Name field is a search combobox (role="combobox"),
    // labelled "Name" (src/components/item/NewItemDialog/NewItemDialog.tsx). On the
    // item detail Info form it is a plain input also labelled "Name"
    // (src/components/item/ItemForm/ItemForm.tsx). getByLabel matches both.
    await this.page.getByLabel('Name', { exact: true }).fill(name)
  }

  async fillDescription(text: string) {
    // Info-tab field: id="description" (textarea, `DescriptionField`; it was
    // id="note" until notes PR 6) — only in the info section on /items/$id.
    // (src/components/item/ItemForm/ItemForm.tsx via ItemForm sections={['info']})
    await this.page.locator('#description').fill(text)
  }

  getDescriptionInput(): Locator {
    // Info-tab field: id="description" (src/components/item/ItemForm/ItemForm.tsx)
    return this.page.locator('#description')
  }

  async save() {
    // The NewItemDialog is a search combobox. When the typed name matches no
    // existing item, the dialog footer shows a Create button labelled
    // Create "<name>" (src/components/item/NewItemDialog/NewItemDialog.tsx).
    // Clicking it creates the item and navigates to /items/$id — wait for that
    // navigation so callers can rely on the item being persisted. The regex
    // excludes /items/new so waitForURL only resolves after the dialog navigates
    // to a real item detail page (e.g. /items/abc123).
    await Promise.all([
      this.page.waitForURL(/\/items\/(?!new)[^/]+$/, { timeout: 10000 }),
      this.page
        .getByRole('dialog')
        .getByRole('button', { name: /create/i })
        .click(),
    ])
  }

  async saveExisting() {
    // For saving an already-existing item (not /items/new) on the Info or
    // Stock tab. Since 2026-11-24 a save STAYS on the page (design
    // docs/features/items/2026-11-24-item-tabs-flat-design.md, part A): it
    // shows the toast "Saved" (`items.detail.saved`, routes/items/$id/index.tsx
    // and stock.tsx) and disables Save again. Wait for both, so the caller can
    // rely on the write having finished. Since 2026-11-25 Save is in the
    // item page's top bar, outside the <form> (owner decision; ItemForm's
    // `submitSlot`, routes/items/$id.tsx).
    const saveButton = this.page.getByRole('button', {
      name: 'Save',
      exact: true,
    })
    await saveButton.click()
    await this.page
      .getByText('Saved', { exact: true })
      .first()
      .waitFor({ timeout: 10000 })
    await expect(saveButton).toBeDisabled()
  }

  async navigateToTab(
    tab: 'tags' | 'nutrients' | 'vendors' | 'recipes' | 'log' | 'stock',
  ) {
    // Navigates directly by URL, so this bypasses the dirty-state navigation
    // guard — do not use it to test the guard.
    // Since 2026-11-24 every tab is one level: /items/$id/{stock,tags,vendors,
    // recipes,log} (src/routes/items/$id/*.tsx). The old /items/$id/relation/…
    // addresses redirect (src/routes/items/$id/).
    const url = this.page.url()
    const match = url.match(/\/items\/([^/?]+)/)
    if (!match) throw new Error(`Not on an item page. Current URL: ${url}`)
    const id = match[1]
    await this.page.goto(`/items/${id}/${tab}`)
  }

  getNutrientSuggestionButton(
    action: 'Accept' | 'Decline',
    nutrient: string,
  ): Locator {
    // The Nutrients tab's suggestion buttons, named "Accept {name}" and
    // "Decline {name}" (`itemNutrients.acceptName` / `declineName`;
    // src/components/reference/NutrientSuggestionRow/NutrientSuggestionRow.tsx)
    return this.page.getByRole('button', { name: `${action} ${nutrient}` })
  }

  getNutrientSuggestionsHeading(): Locator {
    // "Suggestions from the template" (`itemNutrients.suggestionsHeading`;
    // src/routes/items/$id/nutrients.tsx), only while a suggestion is open
    return this.page.getByRole('heading', {
      name: 'Suggestions from the template',
    })
  }

  getDeclinedFold(count: number): Locator {
    // The folded "Declined" list's button, "N declined suggestion(s)" with
    // aria-expanded (`itemNutrients.declinedCount`; src/routes/items/$id/nutrients.tsx)
    return this.page.getByRole('button', {
      name: `${count} declined suggestion${count === 1 ? '' : 's'}`,
    })
  }

  getManageLink(kind: ManageKind): Locator {
    // The gear link in the item top bar, right of Save (the last control),
    // on the Tags, Vendors and Recipes tabs only. aria-label "Manage tags" /
    // "Manage vendors" / "Manage recipes" (`items.detail.manage.*`,
    // src/routes/items/$id.tsx).
    // It opens the Settings list of that kind.
    return this.page.getByRole('link', {
      name: MANAGE_LINK_NAMES[kind],
      exact: true,
    })
  }

  async clickManageLink(kind: ManageKind) {
    // Clicks the gear link and waits for the Settings list of that kind
    // (/settings/household/{tags,vendors,recipes}). For a clean tab only:
    // with an unsaved change the discard dialog opens first.
    await this.getManageLink(kind).click()
    await this.page.waitForURL(
      (url) =>
        url.pathname.replace(/\/$/, '') === `/settings/household/${kind}`,
    )
  }

  async navigateToStockTab() {
    // Stock fields (packed/unpacked, target, threshold, consume amount, package
    // unit, measurement, expiration) live on /items/$id/stock after the
    // item-detail tab refactor — NOT on the Info index route.
    // (src/routes/items/$id/stock.tsx)
    await this.navigateToTab('stock')
  }

  getCurrentItemId(): string {
    // Extract item ID from the current URL (/items/{id} or /items/{id}/*)
    const url = this.page.url()
    const match = url.match(/\/items\/([^/?]+)/)
    if (!match) throw new Error(`Not on an item page. Current URL: ${url}`)
    return match[1]
  }

  async delete() {
    // Trigger the delete confirmation dialog
    await this.page.getByRole('button', { name: /delete/i }).click()
    // Confirm inside the alertdialog (scoped to avoid matching other delete buttons).
    // Wait for navigation away from /items/... — this confirms onSuccess fired and the
    // TanStack Query cache was invalidated before the caller checks the pantry list.
    await Promise.all([
      this.page.waitForURL((url) => !url.pathname.startsWith('/items/'), {
        timeout: 10000,
      }),
      this.page
        .getByRole('alertdialog')
        .getByRole('button', { name: /delete/i })
        .click(),
    ])
  }

  async createAndAssignTag(name: string) {
    // Navigate to the tags tab, create the tag inline, then Save.
    // Caller is responsible for ensuring at least one tag type exists first
    // (tags tab shows "No tags yet. Create tags in Settings." when tagTypes.length === 0).
    await this.navigateToTab('tags')
    // "New Tag" button lives inside the tag type section.
    // exact: true so it doesn't also match the page's "New Tag Type" button
    // (both render on /items/$id/tags — src/routes/items/$id/tags.tsx:116 and :239).
    await this.page
      .getByRole('button', { name: 'New Tag', exact: true })
      .first()
      .click()
    // AddNameDialog label is "Name" (src/components/shared/AddNameDialog/AddNameDialog.tsx:48)
    await this.page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .fill(name)
    await this.page
      .getByRole('dialog')
      .getByRole('button', { name: /add tag/i })
      .click()
    // The tag is created at once and shows as pressed, but only Save gives
    // it to the item (item relations Save, design
    // docs/features/items/2026-11-27-item-relations-save-design.md). Wait for
    // the pressed badge first: Save is off until the new id is in the draft.
    await this.page
      .getByRole('button', { name, exact: true, pressed: true })
      .waitFor()
    await this.saveRelations()
  }

  async saveRelations() {
    // The top bar Save of the Tags, Vendors and Recipes tabs
    // (`TopBarSaveButton`, src/routes/items/$id/tags.tsx:226,
    // vendors.tsx:120, recipes.tsx:134; label `common.save` = "Save"). A
    // badge press changes only the screen; this Save sends the whole list in
    // one write, shows the toast "Saved" (`items.detail.saved`) and turns
    // itself off again. Wait for both, so the caller can rely on the write
    // having finished.
    const saveButton = this.page.getByRole('button', {
      name: 'Save',
      exact: true,
    })
    await expect(saveButton).toBeEnabled()
    await saveButton.click()
    await this.page
      .getByText('Saved', { exact: true })
      .first()
      .waitFor({ timeout: 10000 })
    await expect(saveButton).toBeDisabled()
  }

  async ensureStockTab() {
    // Stock fields moved to /items/$id/stock in the item-detail tab refactor.
    // Navigate there only if not already on the stock route — re-navigating would
    // discard unsaved field edits made by an earlier method call in the same test.
    // (src/routes/items/$id/stock.tsx)
    if (!/\/items\/[^/]+\/stock(?:[/?#]|$)/.test(this.page.url())) {
      await this.navigateToStockTab()
    }
  }

  async ensureInfoTab() {
    // The eight GLOBAL stock CONFIGURATION fields — expiration mode, "expires in
    // N days", the expiration threshold, target/measurement unit, amount per
    // package, consume amount, package unit — live on the Info index route
    // (/items/$id) since v16. Only the five genuinely per-location fields
    // (packed, unpacked, target, refill threshold and that location's own
    // "Expires on" date) stayed on the Stock tab.
    // (src/components/item/ItemForm/ItemForm.tsx — the `showInfo` block)
    //
    // Navigate only when not already on the Info route — re-navigating would
    // discard unsaved field edits made by an earlier method call in the same
    // test. Switching between the Info and Stock tabs unmounts the form, so a
    // test that edits both halves must save in between.
    if (!/\/items\/[^/?#]+\/?(?:[?#]|$)/.test(this.page.url())) {
      await this.page.goto(`/items/${this.getCurrentItemId()}`)
    }
  }

  getPackedQuantityInput(): Locator {
    // Label text starts with "Packed" (e.g., "Packed (pkg)")
    // Use start-anchor regex to avoid matching the "Unpacked" label.
    // Stock field — only on /items/$id/stock (src/routes/items/$id/stock.tsx via ItemForm sections={['stock']}).
    // Callers must navigate to the stock tab first (e.g. await item.navigateToStockTab()).
    return this.page.getByLabel(/^Packed/i)
  }

  async createAndAssignVendor(name: string) {
    // Navigate to Vendors tab, open AddNameDialog, fill and submit, then Save.
    // "New Vendor" button: src/routes/items/$id/vendors.tsx:155.
    await this.navigateToTab('vendors')
    await this.page.getByRole('button', { name: /new vendor/i }).click()
    await this.page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .fill(name)
    await this.page
      .getByRole('dialog')
      .getByRole('button', { name: /add/i })
      .click()
    // The vendor is created at once and shows as pressed; Save assigns it.
    await this.page
      .getByRole('button', { name, exact: true, pressed: true })
      .waitFor()
    await this.saveRelations()
  }

  async assignVendor(name: string) {
    // Press the vendor badge (role="button" aria-pressed=false), then Save.
    // A press changes only the screen; Save writes it.
    // Badge: role="button" aria-pressed={isAssigned} (src/routes/items/$id/vendors.tsx:131)
    await this.page
      .getByRole('button', { name, exact: false, pressed: false })
      .click()
    await this.saveRelations()
  }

  // ── Recipes tab ───────────────────────────────────────────────────────────────

  async clickNewRecipeButton() {
    // "New Recipe" button inline with recipe badges (src/routes/items/$id/recipes.tsx:176)
    await this.page.getByRole('button', { name: /new recipe/i }).click()
  }

  async fillRecipeName(name: string) {
    // AddNameDialog input: label "Name", placeholder "e.g., Pasta Sauce, Smoothie"
    // (src/routes/items/$id/recipes.tsx, src/components/shared/AddNameDialog/AddNameDialog.tsx:48)
    await this.page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .fill(name)
  }

  async submitRecipeDialog() {
    // "Add Recipe" submit button in AddNameDialog (src/routes/items/$id/recipes.tsx).
    // The recipe is created at once, with no items, and shows as pressed.
    // Only `saveRelations()` gives it the item.
    await this.page
      .getByRole('dialog')
      .getByRole('button', { name: /add recipe/i })
      .click()
  }

  getRecipeBadge(name: string) {
    // Recipe badge: role="button" aria-pressed={isAssigned} (src/routes/items/$id/recipes.tsx:151).
    // Pressed means "shown as selected": saved, or pressed and not saved yet.
    return this.page.getByRole('button', { name, exact: false, pressed: true })
  }

  getRecipeDialog() {
    // The AddNameDialog rendered as a dialog (src/components/shared/AddNameDialog/AddNameDialog.tsx)
    return this.page.getByRole('dialog')
  }

  // ── Log tab ──────────────────────────────────────────────────────────────────

  async navigateToLogTab() {
    // Log tab: navigates directly to /items/{id}/log (src/routes/items/$id/log.tsx)
    await this.navigateToTab('log')
  }

  getEmptyLogMessage() {
    // Empty state: text "No history yet." (src/routes/items/$id/log.tsx:21)
    return this.page.getByText('No history yet.')
  }

  getLogEntries() {
    // One <li> per log row, newest first, inside a list named by the tab's
    // label "Log" (`items.detail.tabs.history`, src/routes/items/$id/log.tsx).
    // Since 2026-11-25 (inventory log layout) a row reads
    // "−30 g · Stock count … 470 g" and then the date; the old "+1 → 1 pkg"
    // text and its arrow are gone.
    return this.page
      .getByRole('list', { name: 'Log', exact: true })
      .getByRole('listitem')
  }

  getLogEntryByText(text: string) {
    // Find a log entry containing specific text (note, quantity, etc.) (src/routes/items/$id/log.tsx)
    return this.page.getByText(text)
  }

  getTagBadge(name: string): Locator {
    // Selected tag badge: role="button" aria-pressed=true (src/routes/items/$id/tags.tsx:91).
    // Pressed means "shown as selected": saved, or pressed and not saved yet.
    return this.page.getByRole('button', { name, exact: false, pressed: true })
  }

  getAssignedVendorBadge(name: string): Locator {
    // Selected vendor badge: role="button" aria-pressed=true (src/routes/items/$id/vendors.tsx:131).
    // Pressed means "shown as selected": saved, or pressed and not saved yet.
    return this.page.getByRole('button', { name, exact: false, pressed: true })
  }

  // ── Expiration mode ──────────────────────────────────────────────────────────

  async selectExpirationMode(mode: 'Specific Date' | 'Days from Purchase') {
    // Expiration mode Select trigger: id="expirationMode", role="combobox"
    // Label: "Calculate Expiration based on" (src/components/item/ItemForm/index.tsx:459-461)
    // Modes available: "Specific Date" (value="date"), "Days from Purchase" (value="days")
    // Default is "Specific Date", so selecting "Specific Date" when it's already selected
    // will not appear as an option in the Radix dropdown (Radix hides the selected option).
    //
    // Radix Select also renders a visually-hidden native <select> for form compatibility.
    // To avoid clicking the native <option>, we scope the option click to inside the
    // visible Radix listbox (role="listbox") rather than using getByRole('option') globally.
    //
    // Pattern: click trigger → wait for listbox → click option scoped to listbox
    // The expiration MODE is global and lives on the Info tab (/items/$id) since
    // v16 — only this location's "Expires on" date stayed on the Stock tab.
    await this.ensureInfoTab()
    const trigger = this.page.locator('#expirationMode')
    await trigger.click()
    // Wait for the Radix listbox portal to appear
    const listbox = this.page.getByRole('listbox')
    await listbox.waitFor({ state: 'visible' })
    // Click the option scoped inside the listbox to avoid the hidden native <option>
    await listbox.getByRole('option', { name: mode }).click()
  }

  async fillExpirationDueDate(date: string) {
    // "Expires on" date input: id="expirationDueDate", type="date"
    // Stock field — lives on the Stock tab (/items/$id/stock).
    // Only rendered when expirationMode === 'date' (Specific Date).
    // (src/routes/items/$id/stock.tsx via ItemForm sections={['stock']})
    await this.ensureStockTab()
    await this.page.locator('#expirationDueDate').fill(date)
  }

  async fillEstimatedDueDays(days: string) {
    // "Expires in (days)" input: id="expirationDueDays", type="number"
    // GLOBAL configuration — lives on the Info tab (/items/$id) since v16.
    // Shown when expirationMode === 'days from purchase'
    // (src/components/item/ItemForm/ItemForm.tsx, inside the `showInfo` block)
    await this.ensureInfoTab()
    await this.page.locator('#expirationDueDays').fill(days)
  }

  getConsumeAmountInput() {
    // "Amount per Consume" input: id="consumeAmount" — GLOBAL configuration on
    // the Info tab (/items/$id).
    // (src/components/item/ItemForm/ItemForm.tsx, inside the `showInfo` block)
    return this.page.locator('#consumeAmount')
  }

  async fillConsumeAmount(amount: string) {
    // Sets "Amount per Consume" on the Info tab.
    //
    // NOTE: this used to be mandatory before saving any freshly created item —
    // new items defaulted to consumeAmount 0 and ItemForm's `consumeAmount > 0`
    // validation kept Save disabled. The designer reversed that on 2026-08-24:
    // both create paths now default to 1, so a new item is valid on arrival and
    // no test needs this just to unblock Save. Call it only when a test really
    // wants a specific step size.
    await this.ensureInfoTab()
    await this.getConsumeAmountInput().fill(amount)
  }

  async fillTargetQuantity(quantity: string) {
    // Target Quantity input: id="targetQuantity" — Stock field on /items/$id/stock.
    // (src/routes/items/$id/stock.tsx via ItemForm sections={['stock']})
    await this.ensureStockTab()
    await this.page.locator('#targetQuantity').fill(quantity)
  }

  getTargetQuantityInput(): Locator {
    // Target Quantity input: id="targetQuantity", label "Target Quantity" —
    // per-location Stock field on /items/$id/stock.
    // (src/components/item/ItemForm/ItemForm.tsx:738-755 via sections={['stock']})
    // Callers must navigate to the stock tab first (e.g. await item.navigateToStockTab()).
    return this.page.locator('#targetQuantity')
  }

  getRefillThresholdInput(): Locator {
    // Refill threshold input: id="refillThreshold", label "Refill When Below" —
    // per-location Stock field on /items/$id/stock.
    // (src/components/item/ItemForm/ItemForm.tsx:765-782 via sections={['stock']})
    // Callers must navigate to the stock tab first (e.g. await item.navigateToStockTab()).
    return this.page.locator('#refillThreshold')
  }

  async fillRefillThreshold(quantity: string) {
    // Refill threshold input: id="refillThreshold" — Stock field on /items/$id/stock.
    // (src/routes/items/$id/stock.tsx via ItemForm sections={['stock']})
    await this.ensureStockTab()
    await this.getRefillThresholdInput().fill(quantity)
  }

  async fillPackedQuantity(quantity: string) {
    // Packed quantity input: id="packedQuantity", in Stock section.
    // Lives on the Stock tab (/items/$id/stock), not on /items/$id or /items/new.
    // (src/routes/items/$id/stock.tsx via ItemForm sections={['stock']})
    await this.ensureStockTab()
    await this.page.locator('#packedQuantity').fill(quantity)
  }

  getExpirationModeSelector(): Locator {
    // The Select trigger for expiration mode: id="expirationMode", role="combobox".
    // GLOBAL configuration — only on the Info route /items/$id since v16.
    // Callers must be on the Info tab first.
    // (src/components/item/ItemForm/ItemForm.tsx, inside the `showInfo` block)
    return this.page.locator('#expirationMode')
  }
}
