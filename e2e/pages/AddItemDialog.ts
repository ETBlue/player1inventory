import { expect, type Locator, type Page } from '@playwright/test'
import { withSteps } from './step'

// Add Item (`NewItemDialog`, apps/web/src/components/item/NewItemDialog).
// Since the search Create design
// (docs/features/items/2026-12-04-search-create-add-item-design.md) every
// item search's Create opens it with the typed name: the Pantry list, the
// pantry shelf view, the vendor cart and the four Settings Items tabs.
export class AddItemDialog {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  getDialog(): Locator {
    // DialogTitle t('items.addDialog.title'): "Add Item" or 新增品項
    return this.page.getByRole('dialog', { name: /^(Add Item|新增品項)$/ })
  }

  getNameInput(): Locator {
    // The name field: a combobox labelled t('common.nameLabel'), Name or 名稱
    return this.getDialog().getByRole('combobox', { name: /^(Name|名稱)$/ })
  }

  // The toolbar's Create item was pressed with `name` in the search. Checks
  // that Add Item holds the typed name, presses its Create button
  // (t('items.addDialog.createButton'): Create "<name>" or 建立「<name>」) and
  // waits for the dialog to close.
  async createTypedName(name: string) {
    await expect(this.getNameInput()).toHaveValue(name)
    await this.getDialog()
      .getByRole('button', {
        name: new RegExp(`^(Create "${name}"|建立「${name}」)$`),
      })
      .click()
    await expect(this.getDialog()).toHaveCount(0)
  }
}
