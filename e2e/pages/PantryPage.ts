import { expect, type Locator, type Page } from '@playwright/test'
import { SEVERAL_ROUND_TRIPS_MS } from '../helpers/timeouts'
import { withSteps } from './step'

export class PantryPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo() {
    await this.page.goto('/')
  }

  async clickAddItem() {
    // The add-item button's name is t('pantry.addItem'): "Add item" or, in a
    // TW app, 加入品項 (src/components/item/PantryListView/PantryListView.tsx). On an empty
    // pantry the empty state's button has the same name, because it opens
    // the same empty Add Item dialog (bug doc
    // docs/global/bugs/2026-12-09-bug-cooking-ime-and-create-item-names.md).
    // `first()` is the row 1 button, which is always there.
    await this.page
      .getByRole('button', { name: /^(Add item|加入品項)$/ })
      .first()
      .click()
  }

  getAddItemNameInput(): Locator {
    // The Add Item name field: a combobox labelled t('common.nameLabel'),
    // "Name" or 名稱 (src/components/item/NewItemDialog/NewItemDialog.tsx).
    // Named on purpose: since the template fill form the dialog has a second
    // combobox, the package unit field, so an unnamed `getByRole('combobox')`
    // is a strict mode violation.
    return this.page
      .getByRole('dialog')
      .getByRole('combobox', { name: /^(Name|名稱)$/ })
  }

  async searchFor(name: string) {
    await this.page.getByRole('searchbox').fill(name)
  }

  async clickQuickUpdate(itemName: string) {
    // Quick update button: aria-label="Update quantity of {name}", mode='pantry' in ItemCard
    // (src/.worktrees/.../ItemCard/ItemCard.tsx — onQuickUpdate prop renders Pencil icon button)
    await this.page
      .getByRole('button', { name: `Update quantity of ${itemName}` })
      .click()
  }

  getItemCard(name: string): Locator {
    // ItemCard renders as a <div> (via Card component, src/components/ui/card.tsx)
    // The item name is in an <h3> with capitalize CSS (src/components/item/ItemCard/index.tsx:192)
    // Match the heading element which is unique per item
    return this.page.getByRole('heading', { name, level: 3 })
  }

  async navigateToGroupBy(groupBy: 'shelf' | 'vendor' | 'recipe') {
    // Group-by views are selected by the `groupBy` search param on the pantry
    // route (src/routes/index.tsx — dispatches to ShelfGroupView /
    // VendorGroupView / RecipeGroupView)
    await this.page.goto(`/?groupBy=${groupBy}`)
  }

  getGroupCard(name: string): Locator {
    // GroupCard's clickable body: role="button", named by the group name
    // only (aria-labelledby on the title, in
    // src/components/shared/GroupCard/GroupCard.tsx). The totals and counts
    // are its description, not its name, so `exact: true` still matches.
    // The unfiled buckets carry literal names: "Unsorted" (shelf group-by,
    // ShelfGroupView.tsx:217), "No vendor" (VendorGroupView.tsx:113) and
    // "Not added to recipe" (RecipeGroupView.tsx:123).
    return this.page.getByRole('button', { name, exact: true })
  }

  getQuickUpdateDialog(): Locator {
    // QuickUpdateDialog renders inside a Radix Dialog — role="dialog"
    // (src/components/item/QuickUpdateDialog/QuickUpdateDialog.tsx)
    return this.page.getByRole('dialog')
  }

  getQuickUpdateTargetInput(): Locator {
    // Stock-settings row, Target stepper input:
    // aria-label={`Target quantity (${unpackedUnit})`} — the unit suffix varies per
    // item (package unit or measurement unit), so match the stable prefix.
    // (src/components/item/QuickUpdateDialog/QuickUpdateDialog.tsx — targetAriaLabel)
    return this.getQuickUpdateDialog().getByRole('spinbutton', {
      name: /^Target quantity/,
    })
  }

  getQuickUpdateRefillInput(): Locator {
    // Stock-settings row, Refill stepper input:
    // aria-label={`Refill threshold (${unpackedUnit})`}
    // (src/components/item/QuickUpdateDialog/QuickUpdateDialog.tsx — refillAriaLabel)
    return this.getQuickUpdateDialog().getByRole('spinbutton', {
      name: /^Refill threshold/,
    })
  }

  async clickQuickUpdateStepper(
    control:
      | 'Decrease target quantity'
      | 'Increase target quantity'
      | 'Decrease refill threshold'
      | 'Increase refill threshold',
  ) {
    // Stock-settings +/- buttons carry these exact aria-labels
    // (src/components/item/QuickUpdateDialog/QuickUpdateDialog.tsx — the
    // "Stock settings" grid below the progress bar)
    await this.getQuickUpdateDialog()
      .getByRole('button', { name: control })
      .click()
  }

  async submitQuickUpdate() {
    // Dialog footer submit button, label "Update" — disabled while the local
    // values are untouched (src/components/item/QuickUpdateDialog/QuickUpdateDialog.tsx)
    await this.getQuickUpdateDialog()
      .getByRole('button', { name: 'Update', exact: true })
      .click()
  }

  async openQuickUpdateSettings() {
    // The "Stock settings" section of the quick edit dialog: a Radix
    // Accordion trigger (a button with aria-expanded), closed each time the
    // dialog opens. Text `pantry.quickUpdate.settings.toggle` inside
    // `common.headingEveryLocation` ("Stock settings (applies to every
    // location)", since 2026-12-06)
    // (src/components/item/QuickUpdateDialog/QuickUpdateDialog.tsx). Radix
    // unmounts the closed content, so the fields exist only after this. It
    // is the dialog's only fold since 2026-12-06: it also shows the Advanced
    // Stock Settings fields, under a plain heading
    // (`getQuickUpdateAdvancedHeading`).
    const trigger = this.getQuickUpdateSettingsToggle()
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    // Wait until the section's open animation (`animate-accordion-down`,
    // 0.2s, src/index.css) and the dialog's own open animation have ended.
    // While the section grows, its `overflow-hidden` shows only part of the
    // fields. An axe scan in that time can fail `target-size` on "Decrease
    // consume amount": measured with the animation frozen at 116 to 120 ms,
    // only the top 5px of the stepper row shows, and the input is painted
    // over the button's right edge. Under a high load average the page's
    // animation clock moves only once per frame, so this window can last
    // long. `toBeVisible` does not wait for it: a clipped field still has a
    // bounding box.
    await this.getQuickUpdateDialog().evaluate((dialog) =>
      Promise.all(
        dialog
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished),
      ),
    )
  }

  getQuickUpdateSettingsToggle(): Locator {
    // See `openQuickUpdateSettings`.
    return this.getQuickUpdateDialog().getByRole('button', {
      name: 'Stock settings (applies to every location)',
      exact: true,
    })
  }

  getQuickUpdateAdvancedHeading(): Locator {
    // "Advanced Stock Settings (applies to every location)": a plain h3
    // `SectionHeading` inside the open Stock settings section, not a fold,
    // since 2026-12-06 (src/components/item/QuickUpdateDialog/QuickUpdateDialog.tsx)
    return this.getQuickUpdateDialog().getByRole('heading', {
      level: 3,
      name: 'Advanced Stock Settings (applies to every location)',
      exact: true,
    })
  }

  getQuickUpdatePackageUnitInput(): Locator {
    // Package Unit field: id="quickUpdatePackageUnit", <Label> "Package Unit"
    // (`items.form.packageUnit.label`). The dialog passes the id to
    // StockSettingsFields (QuickUpdateDialog.tsx; StockSettingsFields.tsx)
    return this.getQuickUpdateDialog().locator('#quickUpdatePackageUnit')
  }

  getQuickUpdateConsumableSwitch(): Locator {
    // Consumable switch: id="quickUpdateConsumable", role="switch", <Label>
    // "Consumable" (`items.form.consumable.label`, StockSettingsFields.tsx)
    return this.getQuickUpdateDialog().getByRole('switch', {
      name: 'Consumable',
    })
  }

  getQuickUpdateConsumeAmountInput(): Locator {
    // Amount per Consume field: id="quickUpdateConsumeAmount", the <input>
    // inside its QuantityStepper (StockSettingsFields.tsx). The two buttons
    // are "Decrease consume amount" / "Increase consume amount"
    // (`items.form.consumeAmount.decrease` / `.increase`).
    return this.getQuickUpdateDialog().locator('#quickUpdateConsumeAmount')
  }

  getQuickUpdateConsumeAmountButton(
    name: 'Decrease consume amount' | 'Increase consume amount',
  ): Locator {
    // See `getQuickUpdateConsumeAmountInput`.
    return this.getQuickUpdateDialog().getByRole('button', {
      name,
      exact: true,
    })
  }

  getSettingsConfirmDialog(): Locator {
    // The confirm on top of the quick edit dialog: a Radix AlertDialog
    // (role="alertdialog") titled `pantry.quickUpdate.settings.confirmTitle`
    // (QuickUpdateDialog.tsx). Update opens it only when a setting changed.
    return this.page.getByRole('alertdialog', {
      name: 'Change settings for all locations?',
    })
  }

  async applySettingsChange() {
    // The confirm's "Apply" (`pantry.quickUpdate.settings.apply`): a plain
    // Button, not AlertDialogAction, so it stays open with a spinner while
    // the save runs (QuickUpdateDialog.tsx). On success the view closes both
    // dialogs; wait for that, so the caller can rely on the write. The save
    // writes the settings and the stock conversions of every location
    // (`handleApply`), several round trips, so it waits
    // `SEVERAL_ROUND_TRIPS_MS`, not the 5 s default.
    await this.getSettingsConfirmDialog()
      .getByRole('button', { name: 'Apply', exact: true })
      .click()
    await expect(this.getSettingsConfirmDialog()).toHaveCount(0, {
      timeout: SEVERAL_ROUND_TRIPS_MS,
    })
    await expect(this.page.getByRole('dialog')).toHaveCount(0)
  }

  getNotStockedHereDivider(): Locator {
    // ListSectionDivider carrying t('common.notStockedHere') — "{{count}} not
    // stocked here" (src/components/shelf/ShelfGroupView/ShelfGroupView.tsx:279,
    // VendorGroupView.tsx:206, RecipeGroupView.tsx:216). Also the search
    // tail's bucket-3 divider (ItemSearchTail.tsx) on the flat pantry and
    // shelf detail.
    return this.page.getByText(/\d+ not stocked at /)
  }

  async gotoWithSearch(params: Record<string, string>) {
    // useUrlSearchAndFilters reads the raw `?q=`/`?groupBy=`/`?id=` params
    // off the router location string (src/hooks/useUrlSearchAndFilters.ts),
    // and ItemListToolbar's searchVisible state initializes from `search !==
    // ''` on mount — so a direct navigation with `?q=` already set opens the
    // search row pre-populated, far more robust than driving the toggle.
    const qs = new URLSearchParams(params).toString()
    await this.page.goto(`/?${qs}`, { waitUntil: 'networkidle' })
  }

  getNotInThisListDivider(): Locator {
    // ListSectionDivider carrying t('common.notInThisList') — "{{count}} not
    // in this list"; ItemSearchTail's in-location section (bucket 2)
    // (src/components/item/ItemSearchTail/ItemSearchTail.tsx)
    return this.page.getByText(/\d+ not in this list/)
  }

  getTailActionButton(action: string, itemName: string): Locator {
    // Every row's button carries the same visible label, so the accessible
    // name is t('items.searchTail.rowAction') = "{{action}}: {{name}}"
    // (src/components/item/ItemSearchTail/ItemSearchTail.tsx)
    return this.page.getByRole('button', { name: `${action}: ${itemName}` })
  }

  getDetailHeading(name: string): Locator {
    // The <h1> in the first toolbar row of a detail view (since bulk edit
    // items task B.8 the item list toolbar is the second row), carrying the
    // group's own name: `vendor?.name ?? 'Vendor'`
    // (src/components/vendor/VendorDetailView/VendorDetailView.tsx:218,266) and
    // `recipe?.name ?? 'Recipe'`
    // (src/components/recipe/RecipeDetailView/RecipeDetailView.tsx:237,292 — capitalized by
    // CSS only, so the accessible name is the stored casing).
    //
    // Worth asserting before any tail assertion: `?id=` is passed through
    // `validateSearch` as an arbitrary string with no existence check, so a
    // wrong id renders the FALLBACK title, resolves no vendor/recipe, and
    // suppresses the group action entirely — the tail spec would then fail on
    // a missing button and say nothing about why.
    return this.page.getByRole('heading', { name, level: 1, exact: true })
  }

  getCreateItemButton(): Locator {
    // aria-label={t('itemListToolbar.createItem')} — "Create item"
    // (src/components/item/ItemListToolbar/index.tsx)
    return this.page.getByRole('button', { name: 'Create item' })
  }
  // ── Select mode and bulk edit (bulk edit items, plan task B.9) ──────────

  getSelectButton(): Locator {
    // The Select toggle in the item list toolbar: aria-label
    // t('pantry.bulkEdit.select') = "Select", aria-pressed
    // (src/components/shared/SelectModeButton/SelectModeButton.tsx:24).
    // `exact`, so no other "Select …" name matches.
    return this.page.getByRole('button', { name: 'Select', exact: true })
  }

  getSelectCheckbox(itemName: string): Locator {
    // A card's checkbox in Select mode: aria-label
    // t('pantry.bulkEdit.selectItem') = "Select {name}"
    // (src/components/item/ItemCard/ItemCard.tsx:232)
    return this.page.getByRole('checkbox', {
      name: `Select ${itemName}`,
      exact: true,
    })
  }

  getSelectBar(): Locator {
    // SelectModeBar: a <section> named t('pantry.bulkEdit.selectBar') =
    // "Selected items", so role="region"
    // (src/components/shared/SelectModeBar/SelectModeBar.tsx). It holds
    // "{count} selected" (an <output>), Cancel and Edit.
    return this.page.getByRole('region', { name: 'Selected items' })
  }

  getSelectAllCheckbox(): Locator {
    // The select-all row under row 2 (since 2026-12-05): a checkbox labelled
    // t('pantry.bulkEdit.selectAllShown') = "Select all shown", aria-checked
    // true, false or "mixed"
    // (src/components/shared/SelectAllCheckbox/SelectAllCheckbox.tsx)
    return this.page.getByRole('checkbox', {
      name: 'Select all shown',
      exact: true,
    })
  }

  async selectAllShown() {
    // Unchecked or mixed: a click picks every shown item
    const box = this.getSelectAllCheckbox()
    await expect(box).not.toHaveAttribute('aria-checked', 'true')
    await box.click()
  }

  getMarkCheckedButton(): Locator {
    // t('pantry.markChecked.action') = "Mark as checked": only where the
    // "Not checked" warning is on, off at 0 picks (sub-locations PR W3,
    // SelectModeBar.tsx)
    return this.getSelectBar().getByRole('button', {
      name: 'Mark as checked',
      exact: true,
    })
  }

  getBulkEditButton(): Locator {
    // t('pantry.bulkEdit.edit') = "Edit", off at 0 picks and above 200
    // (SelectModeBar.tsx:47)
    return this.getSelectBar().getByRole('button', {
      name: 'Edit',
      exact: true,
    })
  }

  async openSearch() {
    // The search toggle: aria-label t('itemListToolbar.toggleSearch') =
    // "Toggle search" (src/components/item/ItemListToolbar/ItemListToolbar.tsx:283).
    // The search field it opens is a plain text input with the placeholder
    // "Search items..." (`itemListToolbar.searchPlaceholder`), not a
    // `searchbox`, so `searchFor` does not find it.
    await this.page.getByRole('button', { name: 'Toggle search' }).click()
  }

  getBulkEditDialog(): Locator {
    // BulkEditDialog: a Radix Dialog titled t('pantry.bulkEdit.title') =
    // "Edit {count} item(s)"
    // (src/components/item/BulkEditDialog/BulkEditDialog.tsx:544)
    return this.page.getByRole('dialog', { name: /^Edit \d+ items?$/ })
  }

  getBulkConversionsDialog(): Locator {
    // The converted amounts step: an AlertDialog titled
    // t('pantry.bulkEdit.conversionsTitle') = "Converted amounts"
    // (BulkEditDialog.tsx:778). Next (`pantry.bulkEdit.next`, line 845)
    // moves on to the confirm in the same AlertDialog.
    return this.page.getByRole('alertdialog', { name: 'Converted amounts' })
  }

  getBulkConfirmDialog(): Locator {
    // The confirm: the same AlertDialog, titled
    // t('pantry.bulkEdit.confirmTitle') = "Change {count} item(s)?"
    // (BulkEditDialog.tsx:853)
    return this.page.getByRole('alertdialog', { name: /^Change \d+ items?\?$/ })
  }

  async submitBulkEdit() {
    // The dialog footer's Update (`pantry.quickUpdate.submit`,
    // BulkEditDialog.tsx:747): off until a field changed
    await this.getBulkEditDialog()
      .getByRole('button', { name: 'Update', exact: true })
      .click()
  }

  async applyBulkEdit() {
    // The confirm's Apply (`pantry.quickUpdate.settings.apply`,
    // BulkEditDialog.tsx:940). On success the list closes both dialogs and
    // ends Select mode (design B19); wait for that, so the caller can rely
    // on the write.
    await this.getBulkConfirmDialog()
      .getByRole('button', { name: 'Apply', exact: true })
      .click()
    await expect(this.getBulkConfirmDialog()).toHaveCount(0)
    await expect(this.page.getByRole('dialog')).toHaveCount(0)
    await expect(this.getSelectBar()).toHaveCount(0)
  }
}
