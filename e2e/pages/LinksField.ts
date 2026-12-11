import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

// The Links field of the item and vendor Info tabs
// (apps/web/src/components/shared/LinksField/LinksField.tsx, catalog
// templates plan PRs L2 and L2b). One `fieldset` with the legend "Links".
// Each link is two rows. Row 1: the kind, and a "Remove link {n}" button
// (trash icon). For a vendor the kind is a dropdown, a combobox named
// "Kind of link {n}" with three options (Website, Online shop, Store list);
// for an item it is text read from the address. Row 2: a textbox named
// "Link {n}", and an "Open {name} in a new tab" icon link.
// "Add link" adds an empty row at the end and focuses it.
// The title (plan PR L2c): a link with no title has an "Add title to link
// {n}" button in row 1; it opens a textbox "Title of link {n}" ABOVE row 1.
// An empty title field closes again when the focus leaves it.
export type VendorLinkKind = 'Website' | 'Online shop' | 'Store list'

export class LinksField {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  getField(): Locator {
    // <fieldset><legend>Links</legend> (LinksField.tsx)
    return this.page.getByRole('group', { name: 'Links', exact: true })
  }

  getLinkInput(n: number): Locator {
    // aria-label={t('links.address', { n })} (LinksField.tsx)
    return this.page.getByRole('textbox', { name: `Link ${n}`, exact: true })
  }

  getTitleInput(n: number): Locator {
    // aria-label={t('links.title', { n })} (LinksField.tsx)
    return this.page.getByRole('textbox', {
      name: `Title of link ${n}`,
      exact: true,
    })
  }

  getAddTitleButton(n: number): Locator {
    // aria-label={t('links.addTitleTo', { n })} (LinksField.tsx)
    return this.page.getByRole('button', {
      name: `Add title to link ${n}`,
      exact: true,
    })
  }

  async addTitle(n: number, title: string) {
    // Add title opens the field and focuses it
    await this.getAddTitleButton(n).click()
    await this.getTitleInput(n).fill(title)
  }

  async addLink(n: number, url: string, kind?: VendorLinkKind) {
    // "Add link" (links.add); the new row is row n
    await this.page.getByRole('button', { name: 'Add link' }).click()
    if (kind) await this.pickKind(n, kind)
    await this.getLinkInput(n).fill(url)
  }

  getKindSelect(n: number): Locator {
    // <SelectTrigger aria-label={t('links.kindOf', { n })}> (LinksField.tsx)
    return this.page.getByRole('combobox', {
      name: `Kind of link ${n}`,
      exact: true,
    })
  }

  async pickKind(n: number, kind: VendorLinkKind) {
    // The Radix Select list is a portal: its options are not inside the field
    await this.getKindSelect(n).click()
    await this.page.getByRole('option', { name: kind, exact: true }).click()
  }

  async removeLink(n: number) {
    // aria-label={t('links.remove', { n })} (LinksField.tsx)
    await this.page
      .getByRole('button', { name: `Remove link ${n}`, exact: true })
      .click()
  }
}
