import { expect, type Page, test } from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { MCP_URL, mcpCall } from '../helpers/mcpClient'
import { AccessTokensPage } from '../pages/AccessTokensPage'
import { SettingsPage } from '../pages/SettingsPage'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The Access tokens page, `/settings/access-tokens`, opened from a link row
// in the Account panel (MCP plan PR 3b, task 3b.4; its own page since
// 2026-12-28, with the tabs Active and Revoked):
// the web side of the tokens that `access-tokens-api.spec.ts` (PR 2a) and
// `mcp-shopping-api.spec.ts` (PR 2b) test without a browser.
//
//   | Test | What it proves |
//   |------|----------------|
//   | 1    | the link row opens the page on the Active tab; a token made in the UI works on `/mcp`; the dialog shows it once, hidden until Show token / Show command, with the server URL; after Done it is not on the page; a revoke in the UI turns `/mcp` into `401` and moves the row to the Revoked tab |
//   | 2, 3 | axe (WCAG AA) on both tabs, the new token dialog, the one-time token step and the revoke confirm, in light and dark |
//   | 4    | the link row in the phone `/settings` accordion (390 px) opens the page; dark, scanned |
//
// The page is cloud only, so `a11y.spec.ts` (local and pwa) cannot scan it:
// this file scans it. Cloud only: local mode has no tokens. In `CLOUD_SPECS` and in the
// `local` project's `testIgnore` (e2e/playwright.config.ts).
//
// The token's value is read from the page and used only inside this test. It
// is a test token on the local E2E database; it is never printed.

type Token = { id: string; name: string; revokedAt: string | null }
const LIST = `query { myAccessTokens { id name revokedAt } }`

async function tokensOf(gql: ReturnType<typeof makeGql>): Promise<Token[]> {
  return (await gql<{ myAccessTokens: Token[] }>(LIST)).myAccessTokens
}

/** New token → name → Create. Answers the dialog, on the token step. */
async function createInUi(page: Page, name: string) {
  // "New token": t('settings.account.tokens.newToken')
  await page.getByRole('button', { name: 'New token' }).click()
  const dialog = page.getByRole('dialog', { name: 'New access token' })
  await dialog.getByLabel('Name', { exact: true }).fill(name)
  // The household select starts on the household the person acts in. A
  // text check, not `not.toBeEmpty()`: the select's chevron icon alone makes
  // it "not empty" while no household is shown (bug doc
  // docs/global/bugs/2026-12-26-bug-new-account-household-list.md).
  await expect(dialog.getByRole('combobox', { name: 'Household' })).toHaveText(
    /\S/,
  )
  return dialog
}

test.beforeEach(async ({ page, request }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  // The only cleanup of each test (E2E speed plan, D7).
  await cleanupCloudData(request)
})

test('user can make a token on the Access tokens page, use it on /mcp, and revoke it', async ({
  page,
  request,
}) => {
  const gql = makeGql(request)
  const tokensPage = new AccessTokensPage(page)

  // Given the Account view of the desktop sidebar, with no token yet
  const sidebar = await new SettingsPage(page).openAccountSidebar()

  // When the person opens the link row
  await tokensPage.openFromLinkRow(sidebar)

  // Then the page opens on the Active tab, with no token yet
  await expect(tokensPage.title()).toBeVisible()
  await expect(tokensPage.tab('Active')).toHaveAttribute('aria-current', 'page')
  const main = tokensPage.main()
  await expect(main.getByText('No tokens yet.')).toBeVisible()

  // When the person makes a token
  const dialog = await createInUi(page, 'E2E agent')
  await dialog.getByRole('button', { name: 'Create' }).click()

  // Then the dialog shows the token once, hidden at first
  const field = dialog.getByLabel('Your token')
  await expect(field).toHaveValue('••••••••')
  const command = dialog.getByLabel('Claude Code command')
  await expect(command).toHaveValue(/Bearer ••••••••"$/)
  // And Show token shows it, with the server URL to connect to
  await dialog.getByRole('button', { name: 'Show token', exact: true }).click()
  await expect(field).toHaveValue(/^p1i_pat_[A-Za-z0-9_-]{43}$/)
  const plainToken = await field.inputValue()
  await expect(dialog.getByLabel('Server URL', { exact: true })).toHaveValue(
    MCP_URL,
  )
  // And Show command shows the one-line Claude Code command, with that URL
  // and that token
  await dialog
    .getByRole('button', { name: 'Show command', exact: true })
    .click()
  await expect(command).toHaveValue(
    `claude mcp add --transport http p1i ${MCP_URL} ` +
      `--header "Authorization: Bearer ${plainToken}"`,
  )
  // And each copy button names what it copies
  await expect(
    dialog.getByRole('button', { name: 'Copy token', exact: true }),
  ).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Copy server URL', exact: true }),
  ).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Copy command', exact: true }),
  ).toBeVisible()

  // And the token works on /mcp: the twelve tools (three since catalog
  // templates plan PR M1, three more since PR N1d, suggest_links since
  // vendor links plan PR V1b, suggest_vendor_categories since vendor
  // categories plan PR VC1b)
  const listed = await mcpCall(request, plainToken, 'tools/list')
  expect(listed.status).toBe(200)
  const tools = (listed.body.result as { tools: { name: string }[] }).tools
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    'get_carts',
    'get_items_by_effect',
    'get_shopping_needs',
    'list_effects',
    'list_locations',
    'list_missing_names',
    'list_nutrients',
    'list_tags',
    'list_vendors',
    'suggest_links',
    'suggest_names',
    'suggest_vendor_categories',
  ])

  // When the person presses Done
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()

  // Then the row shows the last four characters, and the token is gone from
  // the page
  await expect(main.getByText('E2E agent')).toBeVisible()
  await expect(main.getByText(`p1i_pat_…${plainToken.slice(-4)}`)).toBeVisible()
  expect(await page.content()).not.toContain(plainToken)
  // And the server has exactly that token
  await expect
    .poll(async () => (await tokensOf(gql)).map((t) => t.name))
    .toEqual(['E2E agent'])

  // When the person revokes it, and confirms
  await main.getByRole('button', { name: 'Revoke E2E agent' }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('Revoke E2E agent?')
  await confirm.getByRole('button', { name: 'Revoke', exact: true }).click()

  // Then the row leaves the Active tab, and focus is on its list heading
  await expect(main.getByText('E2E agent')).toHaveCount(0)
  await expect(tokensPage.listHeading('Active')).toBeFocused()
  // And the Revoked tab has it, with "Revoked" and no Revoke button
  await tokensPage.openTab('Revoked')
  // (inside the row: the tab is named "Revoked" too)
  const row = main.getByRole('listitem').filter({ hasText: 'E2E agent' })
  await expect(row).toBeVisible()
  await expect(row.getByText('Revoked', { exact: true })).toBeVisible()
  await expect(
    main.getByRole('button', { name: 'Revoke E2E agent' }),
  ).toHaveCount(0)
  // And the server has it revoked, and /mcp refuses it
  await expect
    .poll(async () => (await tokensOf(gql))[0]?.revokedAt ?? null)
    .not.toBeNull()
  expect((await mcpCall(request, plainToken, 'tools/list')).status).toBe(401)
})

for (const theme of ['light', 'dark'] as const) {
  test(`access tokens page, both tabs and its dialogs pass axe (${theme})`, async ({
    page,
  }) => {
    if (theme === 'dark') {
      await page.addInitScript(() => {
        localStorage.setItem('theme-preference', 'dark')
      })
    }

    // The Account view of the desktop sidebar, with the link row
    const sidebar = await new SettingsPage(page).openAccountSidebar()
    await injectAxe(page)
    await checkA11y(page, 'nav', AXE_OPTIONS)

    // The page, on the Active tab, with no token
    const tokensPage = new AccessTokensPage(page)
    await tokensPage.openFromLinkRow(sidebar)
    await expect(tokensPage.listHeading('Active')).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, 'main', AXE_OPTIONS)

    // The new token form
    const dialog = await createInUi(page, 'Scan agent')
    await checkDialogA11y(page, '[role="dialog"]')

    // The one-time token step
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(dialog.getByLabel('Your token')).toHaveValue('••••••••')
    await checkDialogA11y(page, '[role="dialog"]')
    // And with the token and the command shown (the toggles pressed)
    await dialog
      .getByRole('button', { name: 'Show token', exact: true })
      .click()
    await dialog
      .getByRole('button', { name: 'Show command', exact: true })
      .click()
    await expect(dialog.getByLabel('Your token')).toHaveValue(/^p1i_pat_/)
    await checkDialogA11y(page, '[role="dialog"]')
    await dialog.getByRole('button', { name: 'Done' }).click()
    await expect(dialog).toBeHidden()

    // The Active tab with a token row
    await expect(page.getByText('Scan agent')).toBeVisible()
    await checkA11y(page, 'main', AXE_OPTIONS)

    // The revoke confirm
    await page.getByRole('button', { name: 'Revoke Scan agent' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await checkDialogA11y(page, '[role="alertdialog"]')
    await confirm.getByRole('button', { name: 'Revoke', exact: true }).click()
    await expect(confirm).toBeHidden()

    // The Revoked tab with the revoked row
    await tokensPage.openTab('Revoked')
    await expect(page.getByText('Scan agent')).toBeVisible()
    await checkA11y(page, 'main', AXE_OPTIONS)
  })
}

test('user on a phone opens the Access tokens page from Settings, dark mode passes axe', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    localStorage.setItem('theme-preference', 'dark')
  })

  // When the person opens Settings on a phone
  await page.goto('/settings')

  // Then the Account section holds the link row
  const tokensPage = new AccessTokensPage(page)
  await expect(
    tokensPage.main().getByRole('link', { name: /^Access tokens/ }),
  ).toBeVisible()
  await injectAxe(page)
  await checkA11y(page, 'main', AXE_OPTIONS)

  // When the person taps it, the page opens on the Active tab, with New token
  await tokensPage.openFromLinkRow(tokensPage.main())
  await expect(tokensPage.tab('Active')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: 'New token' })).toBeVisible()
  await injectAxe(page)
  await checkA11y(page, 'main', AXE_OPTIONS)
})
