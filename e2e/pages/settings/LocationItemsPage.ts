import type { Locator, Page } from '@playwright/test'
import { withSteps } from '../step'

/**
 * The Items tab of one location (location items tab plan, PR W2):
 * `/settings/household/locations/$id/items`.
 *
 * | Part | Where in apps/web/src | Found by |
 * |---|---|---|
 * | a row's tick | `components/item/ItemCard/ItemCard.tsx` (`mode="tag-assignment"`) | checkbox "Add {name}" when off, "Remove {name}" when on |
 * | Select all | `components/pantry/SelectAllCheckbox/SelectAllCheckbox.tsx` | checkbox "Select all shown" (`pantry.bulkEdit.selectAllShown`) |
 * | Save | `components/shared/TopBarSaveButton`, in the layout's top bar (`routes/settings/household/locations/$id.tsx`) | button "Save" |
 * | the tabs | `routes/settings/household/locations/$id.tsx` | `navigation` "Location sections" (`settings.locations.tabsLabel`), links "Info" and "Items" |
 * | the confirm | `components/location/RemoveLocationItemsDialog` | `alertdialog`; button "Remove and save" (`settings.locations.items.confirm.confirm`) |
 * | the unsaved dialog | `components/shared/UnsavedChangesDialog` | `alertdialog` "Unsaved changes" |
 */
export class LocationItemsPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo(locationId: string) {
    await this.page.goto(`/settings/household/locations/${locationId}/items`)
  }

  /** The tick of one item, whatever its state: "Add X" or "Remove X". */
  tick(name: string): Locator {
    return this.page
      .getByRole('main')
      .getByRole('checkbox', { name: new RegExp(`^(Add|Remove) ${name}$`) })
  }

  selectAll(): Locator {
    return this.page.getByRole('checkbox', { name: 'Select all shown' })
  }

  saveButton(): Locator {
    return this.page.getByRole('button', { name: 'Save' })
  }

  tab(name: 'Info' | 'Items'): Locator {
    return this.page
      .getByRole('navigation', { name: 'Location sections' })
      .getByRole('link', { name })
  }

  confirmDialog(): Locator {
    return this.page.getByRole('alertdialog').filter({ hasText: 'Remove' })
  }

  confirmRemove(): Locator {
    return this.confirmDialog().getByRole('button', { name: 'Remove and save' })
  }

  unsavedDialog(): Locator {
    return this.page.getByRole('alertdialog', { name: 'Unsaved changes' })
  }
}
