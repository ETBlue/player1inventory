import type { Locator, Page } from '@playwright/test'
import { withSteps } from './step'

/** `s` with every RegExp special character escaped. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * **Switch to…**, its dialog, the **Create new** dialog and the one-time
 * "household changed" message (households H7 tasks L.3 and L.4). Switch to…
 * opens a dialog since 2026-12-10 (a menu before).
 *
 * | Part | Where in apps/web/src | Found by |
 * |---|---|---|
 * | the trigger | `components/household/HouseholdSwitcher/HouseholdSwitcher.tsx`, the last item of the desktop household sidebar | button "Switch to…" (`householdSwitcher.trigger`) |
 * | the switch dialog | the same file | `dialog` "Switch household" (`householdSwitcher.dialogTitle`) |
 * | one row per household | the same file | `radio`, named "{household} {role}", plus " Current" on the current one, which starts checked (`aria-checked`) |
 * | Switch | the same file | button "Switch" (`householdSwitcher.switch`), off while the current household is picked |
 * | Create new | the same file | button "Create new" (`householdSwitcher.createNew`) |
 * | the dialog | `components/household/CreateHouseholdDialog/CreateHouseholdDialog.tsx` | `dialog` "Create a new household" (`createHouseholdDialog.title`) |
 * | the message after a stale tab reloads | `components/app-shell/HouseholdChangedNotice/HouseholdChangedNotice.tsx` | an `<output>` (role `status`) holding both household names |
 *
 * The household sidebar shows on `/settings/household` and its list pages,
 * on a desktop screen only (`hidden lg:flex`). The cloud project uses
 * Desktop Chrome, so `navigateTo` opens `/settings/household`.
 */
export class HouseholdSwitcher {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo() {
    await this.page.goto('/settings/household')
  }

  sidebar(): Locator {
    return this.page.getByRole('navigation', { name: 'Sidebar navigation' })
  }

  trigger(): Locator {
    return this.sidebar().getByRole('button', {
      name: 'Switch to…',
      exact: true,
    })
  }

  /** The open switch dialog. */
  dialog(): Locator {
    return this.page.getByRole('dialog', { name: 'Switch household' })
  }

  /**
   * The row of one household: a radio button. Its accessible name is the
   * household name as stored, a space, then the person's role there ("The
   * Lin home Owner"), and " Current" on the household the person acts in.
   */
  row(householdName: string): Locator {
    return this.dialog().getByRole('radio', {
      name: new RegExp(`^${escapeRegExp(householdName)} `),
    })
  }

  /** The dialog's main action. A pick alone switches nothing. */
  switchButton(): Locator {
    return this.dialog().getByRole('button', { name: 'Switch', exact: true })
  }

  async open() {
    await this.trigger().click()
    await this.dialog().waitFor()
  }

  /**
   * Open the dialog, pick another household and press Switch. The page then
   * loads the same settings page again (a row page: its section's list),
   * since 2026-11-23 (`pageAfterSwitch` in
   * apps/web/src/hooks/useMyHouseholds.ts).
   */
  async switchTo(householdName: string) {
    await this.open()
    await this.row(householdName).click()
    await this.switchButton().click()
  }

  createDialog(): Locator {
    return this.page.getByRole('dialog', { name: 'Create a new household' })
  }

  async openCreateDialog() {
    await this.open()
    await this.dialog()
      .getByRole('button', { name: 'Create new', exact: true })
      .click()
    await this.createDialog().waitFor()
  }

  /**
   * Create new, type the name, press Create. The page then loads the same
   * settings page again, like `switchTo`.
   */
  async createNew(name: string) {
    await this.openCreateDialog()
    await this.createDialog().getByLabel('Household name').fill(name)
    await this.createDialog()
      .getByRole('button', { name: 'Create', exact: true })
      .click()
  }

  /**
   * The one-time message after a stale tab was moved (owner decision O51).
   *
   * THE ONLY PLACE THAT MATCHES ITS TEXT. It looks for the `<output>` (role
   * `status`) that holds BOTH names, not for the full sentence, so a later
   * change of wording does not break it. The English text
   * (`householdChanged.notice`, owner decision O56-A): "You are now in
   * {household}. This page still showed {oldHousehold}, so it was reloaded.
   * If you were saving a change, it was not saved."
   */
  changedNotice(nowIn: string, oldHousehold: string): Locator {
    return this.page
      .getByRole('status')
      .filter({ hasText: nowIn })
      .filter({ hasText: oldHousehold })
  }
}
