import { expect, type Page, test } from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { MCP_URL, mcpCall } from '../helpers/mcpClient'
import { SettingsPage } from '../pages/SettingsPage'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The access tokens card in the Account panel (MCP plan PR 3b, task 3b.4):
// the web side of the tokens that `access-tokens-api.spec.ts` (PR 2a) and
// `mcp-shopping-api.spec.ts` (PR 2b) test without a browser.
//
//   | Test | What it proves |
//   |------|----------------|
//   | 1    | a token made in the UI works on `/mcp`; the dialog shows it once, with the server URL and the Claude Code command (and Copy token, Copy server URL, Copy command); after Done it is not on the page; a revoke in the UI turns `/mcp` into `401` and the row says "Revoked" |
//   | 2, 3 | axe (WCAG AA) on the card, the new token dialog, the one-time token step and the revoke confirm, in light and dark |
//   | 4    | the card in the phone `/settings` accordion (390 px), dark, scanned |
//
// Cloud only: the card is not in local mode. In `CLOUD_SPECS` and in the
// `local` project's `testIgnore` (e2e/playwright.config.ts).
//
// The token's value is read from the page and used only inside this test. It
// is a test token on the local E2E database; it is never printed.

type Token = { id: string; name: string; revokedAt: string | null }
const LIST = `query { myAccessTokens { id name revokedAt } }`

async function tokensOf(gql: ReturnType<typeof makeGql>): Promise<Token[]> {
  return (await gql<{ myAccessTokens: Token[] }>(LIST)).myAccessTokens
}

/** The card, found by its heading (AccessTokensCard.tsx). */
function tokensHeading(page: Page) {
  return page.getByRole('heading', { name: 'Access tokens' })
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

test('user can make a token in Account, use it on /mcp, and revoke it', async ({
  page,
  request,
}) => {
  const gql = makeGql(request)

  // Given the Account view of the desktop sidebar, with no token yet
  const sidebar = await new SettingsPage(page).openAccountSidebar()
  await expect(tokensHeading(page)).toBeVisible()
  await expect(sidebar.getByText('No tokens yet.')).toBeVisible()

  // When the person makes a token
  const dialog = await createInUi(page, 'E2E agent')
  await dialog.getByRole('button', { name: 'Create' }).click()

  // Then the dialog shows the token once, and the server URL to connect to
  const field = dialog.getByLabel('Your token')
  await expect(field).toHaveValue(/^p1i_pat_[A-Za-z0-9_-]{43}$/)
  const plainToken = await field.inputValue()
  await expect(dialog.getByLabel('Server URL', { exact: true })).toHaveValue(
    MCP_URL,
  )
  // And the one-line Claude Code command, with that URL and that token
  await expect(dialog.getByLabel('Claude Code command')).toHaveValue(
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
  await expect(sidebar.getByText('E2E agent')).toBeVisible()
  await expect(
    sidebar.getByText(`p1i_pat_…${plainToken.slice(-4)}`),
  ).toBeVisible()
  expect(await page.content()).not.toContain(plainToken)
  // And the server has exactly that token
  await expect
    .poll(async () => (await tokensOf(gql)).map((t) => t.name))
    .toEqual(['E2E agent'])

  // When the person revokes it, and confirms
  await sidebar.getByRole('button', { name: 'Revoke E2E agent' }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('Revoke E2E agent?')
  await confirm.getByRole('button', { name: 'Revoke', exact: true }).click()

  // Then the row says Revoked, has no Revoke button, and focus is on the
  // card heading
  await expect(sidebar.getByText('Revoked', { exact: true })).toBeVisible()
  await expect(
    sidebar.getByRole('button', { name: 'Revoke E2E agent' }),
  ).toHaveCount(0)
  await expect(tokensHeading(page)).toBeFocused()
  // And the server has it revoked, and /mcp refuses it
  await expect
    .poll(async () => (await tokensOf(gql))[0]?.revokedAt ?? null)
    .not.toBeNull()
  expect((await mcpCall(request, plainToken, 'tools/list')).status).toBe(401)
})

for (const theme of ['light', 'dark'] as const) {
  test(`access tokens card and its dialogs pass axe (${theme})`, async ({
    page,
  }) => {
    if (theme === 'dark') {
      await page.addInitScript(() => {
        localStorage.setItem('theme-preference', 'dark')
      })
    }

    // The card, with one token, in the desktop sidebar
    await new SettingsPage(page).openAccountSidebar()
    await expect(tokensHeading(page)).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, 'nav', AXE_OPTIONS)

    // The new token form
    const dialog = await createInUi(page, 'Scan agent')
    await checkDialogA11y(page, '[role="dialog"]')

    // The one-time token step
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(dialog.getByLabel('Your token')).toHaveValue(/^p1i_pat_/)
    await checkDialogA11y(page, '[role="dialog"]')
    await dialog.getByRole('button', { name: 'Done' }).click()
    await expect(dialog).toBeHidden()

    // The card with a token row
    await expect(page.getByText('Scan agent')).toBeVisible()
    await checkA11y(page, 'nav', AXE_OPTIONS)

    // The revoke confirm
    await page.getByRole('button', { name: 'Revoke Scan agent' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await checkDialogA11y(page, '[role="alertdialog"]')
  })
}

test('user on a phone sees the access tokens card in Settings, dark mode passes axe', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    localStorage.setItem('theme-preference', 'dark')
  })

  // When the person opens Settings on a phone
  await page.goto('/settings')

  // Then the Account section holds the card, with New token
  await expect(tokensHeading(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'New token' })).toBeVisible()
  await injectAxe(page)
  await checkA11y(page, 'main', AXE_OPTIONS)
})
