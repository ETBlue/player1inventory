import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

// The Links field of the item and vendor Info tabs
// (apps/web/src/components/shared/LinksField/LinksField.tsx, catalog
// templates plan PR L2). One `fieldset` with the legend "Links"; each row is a
// textbox named "Link {n}", a "Remove link {n}" button, and for a vendor a
// group "Kind of link {n}" of three buttons (Website, Online shop, Store list).
// "Add link" adds an empty row at the end and focuses it.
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

  async addLink(n: number, url: string, kind?: VendorLinkKind) {
    // "Add link" (links.add); the new row is row n
    await this.page.getByRole('button', { name: 'Add link' }).click()
    if (kind) {
      // <fieldset><legend class="sr-only">Kind of link {n}</legend> (LinksField.tsx)
      await this.page
        .getByRole('group', { name: `Kind of link ${n}`, exact: true })
        .getByRole('button', { name: kind, exact: true })
        .click()
    }
    await this.getLinkInput(n).fill(url)
  }

  getKindButton(n: number, kind: VendorLinkKind): Locator {
    return this.page
      .getByRole('group', { name: `Kind of link ${n}`, exact: true })
      .getByRole('button', { name: kind, exact: true })
  }

  async removeLink(n: number) {
    // aria-label={t('links.remove', { n })} (LinksField.tsx)
    await this.page
      .getByRole('button', { name: `Remove link ${n}`, exact: true })
      .click()
  }
}
