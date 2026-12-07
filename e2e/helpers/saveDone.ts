import { expect, type Page } from '@playwright/test'

/**
 * Waits until the top bar Save is off AND not spinning, in ONE check: the
 * save is done and nothing is unsaved.
 *
 * One locator, not two assertions. Two assertions ("no spinner", then
 * "disabled") run at two moments: the first can pass before the save starts
 * spinning and the second while it spins, so the test went on while the
 * write was still running. In `local` a reload then lost the write (release
 * gate 2026-12-07,
 * docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md).
 *
 * Save: `TopBarSaveButton`, aria-label "Save"; the spinner is the
 * `.animate-spin` icon of `Button` (`isLoading`).
 */
export async function expectSaveDone(page: Page) {
  await expect(
    page
      .getByRole('button', { name: 'Save', disabled: true })
      .filter({ hasNot: page.locator('.animate-spin') }),
  ).toBeVisible()
}
