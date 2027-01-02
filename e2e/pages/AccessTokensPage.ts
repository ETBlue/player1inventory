import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

/**
 * The person's Access tokens page, `/settings/access-tokens`, cloud only
 * (apps/web/src/routes/settings/access-tokens.tsx). Two tabs: Active (the
 * default, `/settings/access-tokens`) and Revoked
 * (`/settings/access-tokens/revoked`). Each tab is `AccessTokenList`
 * (apps/web/src/components/account/AccessTokens/AccessTokenList.tsx).
 */
export class AccessTokensPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  /** The route `/settings/access-tokens` (access-tokens.tsx, `createFileRoute`). */
  async navigateTo() {
    await this.page.goto('/settings/access-tokens')
  }

  /**
   * From the 👤 Account view of the desktop sidebar or the phone `/settings`
   * accordion: the link row "Access tokens"
   * (`settings.account.tokens.title`, `AccessTokensLink` in
   * apps/web/src/components/account/AccountPanel/AccountPanel.tsx).
   */
  async openFromLinkRow(within: Locator) {
    await within.getByRole('link', { name: /^Access tokens/ }).click()
    await this.page.waitForURL('**/settings/access-tokens')
  }

  /** The app's `<main>` (apps/web/src/components/app-shell/Layout/Layout.tsx). */
  main(): Locator {
    return this.page.getByRole('main')
  }

  /** The page title in row 1 (`settings.account.tokens.title`, `LayoutInnerPages`). */
  title(): Locator {
    return this.main().getByRole('heading', { level: 1, name: 'Access tokens' })
  }

  /**
   * One tab of row 2, inside the `<nav>` named "Access token sections"
   * (`settings.account.tokens.tabsLabel`; tab names `tabActive` "Active",
   * `tabRevoked` "Revoked"; access-tokens.tsx).
   */
  tab(name: 'Active' | 'Revoked'): Locator {
    return this.main()
      .getByRole('navigation', { name: 'Access token sections' })
      .getByRole('link', { name, exact: true })
  }

  /** Open one tab by its link, and wait for its address. */
  async openTab(name: 'Active' | 'Revoked') {
    await this.tab(name).click()
    await this.page.waitForURL(
      name === 'Active'
        ? '**/settings/access-tokens'
        : '**/settings/access-tokens/revoked',
    )
  }

  /**
   * The list heading with its count: "Active tokens (n)"
   * (`settings.account.tokens.activeHeading`) or "Revoked and expired tokens
   * (n)" (`revokedHeading`). It takes the focus after a revoke
   * (AccessTokenList.tsx).
   */
  listHeading(tab: 'Active' | 'Revoked'): Locator {
    return this.main().getByRole('heading', {
      level: 2,
      name: tab === 'Active' ? /^Active tokens/ : /^Revoked and expired tokens/,
    })
  }
}
