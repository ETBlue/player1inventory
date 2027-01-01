import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

// The Move… button and the move stock dialog (move stock plan M2), opened
// from the Pantry quick edit dialog or the item Stock tab.
export class MoveStockDialogPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  getMoveButton(itemName: string, location: string): Locator {
    // aria-label "Move {item} from {location}", "Move {item} into
    // {location}" or "Move {item} into or out of {location}", by the
    // directions that are possible (`items.moveStock.buttonLabel`,
    // `buttonLabelInto`, `buttonLabelBoth`,
    // apps/web/src/components/item/MoveStockAction/MoveStockAction.tsx)
    const literal = (text: string) =>
      text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return this.page.getByRole('button', {
      name: new RegExp(
        `^Move ${literal(itemName)} (from|into|into or out of) ${literal(location)}$`,
      ),
    })
  }

  getDialog(): Locator {
    // The dialog titled "Move {item}" (`items.moveStock.title`,
    // apps/web/src/components/item/MoveStockDialog/MoveStockDialog.tsx)
    return this.page.getByRole('dialog', { name: /^Move / })
  }

  async pickDirectionInto(location: string) {
    // The "Into {location}" button of the direction group, shown when both
    // directions are possible (`items.moveStock.directionIn`,
    // MoveStockDialog.tsx)
    await this.getDialog()
      .getByRole('button', { name: `Into ${location}`, exact: true })
      .click()
  }

  async pickSource(label: string) {
    // The "Move from" Select of the "into" direction; options are the
    // location paths that hold the item (MoveStockDialog.tsx,
    // `items.moveStock.fromSelect`)
    await this.getDialog().getByRole('combobox', { name: 'Move from' }).click()
    await this.page.getByRole('option', { name: label, exact: true }).click()
  }

  async pickTarget(label: string) {
    // The "Move to" Select; options are location paths
    // (MoveStockDialog.tsx, `items.moveStock.to`)
    await this.getDialog().getByRole('combobox', { name: 'Move to' }).click()
    await this.page.getByRole('option', { name: label, exact: true }).click()
  }

  async increasePacked(times: number) {
    // The Packed stepper's "+" button, aria-label "Increase packed"
    // (QuantityStepper inside MoveStockDialog.tsx)
    const plus = this.getDialog().getByRole('button', {
      name: /increase packed/i,
    })
    for (let i = 0; i < times; i++) await plus.click()
  }

  getTargetQuantityInput(): Locator {
    // The new-place "Target quantity" stepper (MoveStockDialog.tsx)
    return this.getDialog().getByRole('spinbutton', {
      name: /^Target quantity/,
    })
  }

  async submit() {
    // The footer "Move" button (`items.moveStock.move`, MoveStockDialog.tsx)
    await this.getDialog()
      .getByRole('button', { name: 'Move', exact: true })
      .click()
  }
}
