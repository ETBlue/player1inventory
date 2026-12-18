import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

// The Links field of the item and vendor Info tabs
// (apps/web/src/components/shared/LinksField/LinksField.tsx, catalog
// templates plan PRs L2 and L2b). One `fieldset` with the legend "Links".
// Each link is exactly two rows (plan PR L2d), and a thin line separates two
// links. Edit mode: row 1 has the visible label "Title": the kind dropdown,
// a combobox named "Title of link {n}" (vendor and cart: Website, Online
// shop, Store list, Map; a map address in a Website row picks Map; item: the source names and "Other site"; both: "Custom" last), and
// a "Remove link {n}" button (trash icon). With Custom picked, a textbox
// "Custom title of link {n}" shows in row 1, after the dropdown. Row 2 has
// the visible label "URL": a textbox named "URL of link {n}", and an
// "Open {name} in a new tab" icon link, named by the title for a Custom link.
// "Add link" adds an empty row at the end and focuses it. Read only (and the
// "Other links"): ONE real link, named "{title or kind} (opens in a new tab)";
// the address is not shown as text (owner review of #664, round 2), and the
// source or host shows under it in small text.
export type VendorLinkKind = 'Website' | 'Online shop' | 'Store list' | 'Map'
export type LinkKindOption = VendorLinkKind | 'Custom' | (string & {})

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
    // <label for> with the sr-only text t('links.urlOf', { n }) (LinksField.tsx)
    return this.page.getByRole('textbox', {
      name: `URL of link ${n}`,
      exact: true,
    })
  }

  getTitleInput(n: number): Locator {
    // aria-label={t('links.customTitleOf', { n })} (LinksField.tsx)
    return this.page.getByRole('textbox', {
      name: `Custom title of link ${n}`,
      exact: true,
    })
  }

  async setCustomTitle(n: number, title: string) {
    // Pick Custom in the kind dropdown: the title field opens in row 1
    await this.pickKind(n, 'Custom')
    await this.getTitleInput(n).fill(title)
  }

  async addLink(n: number, url: string, kind?: VendorLinkKind) {
    // "Add link" (links.add); the new row is row n
    await this.page.getByRole('button', { name: 'Add link' }).click()
    if (kind) await this.pickKind(n, kind)
    await this.getLinkInput(n).fill(url)
  }

  getKindSelect(n: number): Locator {
    // <label for> the SelectTrigger, sr-only t('links.titleOf', { n }) (LinksField.tsx)
    return this.page.getByRole('combobox', {
      name: `Title of link ${n}`,
      exact: true,
    })
  }

  async pickKind(n: number, kind: LinkKindOption) {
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
