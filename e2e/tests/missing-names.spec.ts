import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS } from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import { newUserContext } from '../helpers/userContext'
import { makeGql } from '../utils/cloud'

// The "Missing names" page, catalog templates plan PR T3 (design 8).
//
// RUNS IN BOTH PROJECTS (local and cloud). In the cloud list: Approve sends
// ONE `applyNames` (since plan PR M2; the existing update mutations before),
// so the cloud run is the one that reaches real SQL. The stored AI
// suggestions are in `mcp-suggestions.spec.ts`. Every write is read back from the BACKEND (IndexedDB in local,
// GraphQL in cloud), never from the page.
//
// What lets each test fail:
// - Approve TW: Milk has { en: 'Milk' }. Only a write that ADDS tw: 牛奶 and
//   keeps en gives { en: 'Milk', tw: '牛奶' }.
// - Approve EN: 豆漿 has { tw: '豆漿' }. The proposal goes the other way
//   (owner answer Q10: both directions).
// - The member test: a household member sees the proposal as text, with no
//   field and no button (cloud only: local mode has no roles).
// - Reject (plan PR M2b): the rejection is read back from the backend
//   (IndexedDB `nameProposalRejections`, Dexie v27, in local;
//   `rejectedNameProposals` in cloud), and a page load must not show the
//   proposal again. Restore deletes it, and the proposal comes back.

const HOME = 'HOME'
const MILK = 'aaaaaaaa-0a0e-0000-0000-000000000001'
const SOY = 'aaaaaaaa-0a0e-0000-0000-000000000002'
const EGGS = 'aaaaaaaa-0a0e-0000-0000-000000000003'

const FIXTURE: Fixture = {
  locations: [{ key: HOME, name: 'My Home', isDefault: true }],
  vendors: [],
  items: [
    { id: MILK, name: 'Milk', names: { en: 'Milk' } },
    { id: SOY, name: '豆漿', names: { tw: '豆漿' } },
    // Both names: never listed
    { id: EGGS, name: 'Eggs', names: { en: 'Eggs', tw: '雞蛋' } },
  ],
  stocks: [],
  shelves: [],
  recipes: [],
}

const REJECTED_PROPOSALS = `query {
  rejectedNameProposals { targetId field lang text }
}`

/** The stored rejected template proposals, read from the backend. */
async function readRejections(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string[]> {
  const rows: Record<string, unknown>[] =
    baseURL === CLOUD_WEB_URL
      ? (
          await makeGql(request)<{
            rejectedNameProposals: Record<string, unknown>[]
          }>(REJECTED_PROPOSALS)
        ).rejectedNameProposals
      : await readRows(page, 'nameProposalRejections')
  return rows.map((r) => `${r.targetId}:${r.field}:${r.lang}:${r.text}`)
}

const ITEM_NAMES = `query ($id: ID!) {
  item(id: $id) { names { lang value } }
}`

type NameMap = Record<string, string>

async function seed(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  if (baseURL === CLOUD_WEB_URL) return seedCloudFixture(request, FIXTURE)
  return seedLocalFixture(page, FIXTURE)
}

/** The item's names map, read from the backend of this project. */
async function readNames(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
): Promise<NameMap | undefined> {
  if (baseURL === CLOUD_WEB_URL) {
    const { item } = await makeGql(request)<{
      item: { names: { lang: string; value: string }[] } | null
    }>(ITEM_NAMES, { id: itemId })
    if (!item) return undefined
    return Object.fromEntries(item.names.map((p) => [p.lang, p.value]))
  }
  const row = (await readRows(page, 'items')).find((r) => r.id === itemId)
  return row?.names as NameMap | undefined
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
    localStorage.setItem('i18n-language', 'en')
  })
  if (baseURL === CLOUD_WEB_URL) {
    // The only cleanup of each test (E2E speed plan, decision D7)
    await cleanupCloudData(request, [E2E_USER_ID, MEMBER])
  }
})

test.afterEach(async ({ page, baseURL }) => {
  if (baseURL === CLOUD_WEB_URL) return
  await page.goto('/')
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    await Promise.all(
      dbs.map(
        ({ name }) =>
          new Promise<void>((resolve, reject) => {
            if (!name) {
              resolve()
              return
            }
            const req = indexedDB.deleteDatabase(name)
            req.onsuccess = () => resolve()
            req.onerror = () => reject(req.error)
            req.onblocked = () => resolve()
          }),
      ),
    )
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can approve a missing TW name from the template', async ({
  page,
  request,
  baseURL,
}) => {
  // Given Milk with an EN name only
  await seed(page, request, baseURL)

  // When the user opens Missing names and approves the TW proposal
  await page.goto('/settings/household/names')
  const field = page.getByLabel('TW name of Milk', { exact: true })
  await expect(field).toHaveValue('牛奶')
  await expect(page.getByLabel(/Eggs/, { exact: true })).toHaveCount(0)
  await page
    .getByRole('button', { name: 'Approve the TW name of Milk' })
    .click()

  // Then the backend holds both names, and the EN name is unchanged
  await expect
    .poll(() => readNames(page, request, baseURL, MILK))
    .toEqual({ en: 'Milk', tw: '牛奶' })
  // And the line is gone from the page
  await expect(field).toHaveCount(0)
})

test('user can approve a missing EN name from the template', async ({
  page,
  request,
  baseURL,
}) => {
  // Given 豆漿 with a TW name only
  await seed(page, request, baseURL)

  // When the user narrows to "Missing EN" and approves
  await page.goto('/settings/household/names')
  await page.getByRole('button', { name: 'Missing EN' }).click()
  await expect(page.getByLabel('EN name of 豆漿', { exact: true })).toHaveValue(
    'Soy Milk',
  )
  await expect(page.getByLabel('TW name of Milk', { exact: true })).toHaveCount(
    0,
  )
  await page
    .getByRole('button', { name: 'Approve the EN name of 豆漿' })
    .click()

  // Then the backend holds both names
  await expect
    .poll(() => readNames(page, request, baseURL, SOY))
    .toEqual({ en: 'Soy Milk', tw: '豆漿' })
})

test('user can reject a template proposal for good, and restore it', async ({
  page,
  request,
  baseURL,
}) => {
  // Given Milk with the template proposal 牛奶
  await seed(page, request, baseURL)
  await page.goto('/settings/household/names')
  const field = page.getByLabel('TW name of Milk', { exact: true })
  await expect(field).toHaveValue('牛奶')

  // When the user rejects it
  await page
    .getByRole('button', {
      name: 'Reject the proposal for the TW name of Milk',
    })
    .click()

  // Then the backend stores the rejection
  await expect
    .poll(() => readRejections(page, request, baseURL))
    .toEqual([`${MILK}:names:tw:牛奶`])

  // And after a new page load the proposal is still gone (豆漿's shows)
  await page.reload()
  await expect(page.getByLabel('EN name of 豆漿', { exact: true })).toHaveValue(
    'Soy Milk',
  )
  await expect(field).toHaveValue('')

  // When the user restores it from the Rejected list
  await page.getByRole('button', { name: 'Rejected', exact: true }).click()
  await expect(page.getByText(/From the template/)).toBeVisible()
  await page
    .getByRole('button', {
      name: 'Restore the template proposal for the TW name of Milk',
    })
    .click()

  // Then the backend holds no rejection, and Waiting proposes 牛奶 again
  await expect.poll(() => readRejections(page, request, baseURL)).toEqual([])
  await page.getByRole('button', { name: 'Waiting', exact: true }).click()
  await expect(field).toHaveValue('牛奶')
})

test('user sees the number of missing names in the household sidebar', async ({
  page,
  request,
  baseURL,
}) => {
  // Given two rows with one name each, on a desktop screen
  await page.setViewportSize({ width: 1280, height: 800 })
  await seed(page, request, baseURL)

  // When the user opens the household settings
  await page.goto('/settings/household')

  // Then the sidebar link says 2
  const nav = page.getByRole('navigation', { name: 'Sidebar navigation' })
  await expect(
    nav.getByRole('link', { name: 'Missing names 2', exact: true }),
  ).toBeVisible()
})

const MEMBER = `${E2E_SECOND_USER_ID}-missing-names-member`

test('user who is a household member sees the missing names read only', async ({
  request,
  browser,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'roles exist in cloud mode only')
  // Given the owner's catalog, and a member added before their first request
  await seedCloudFixture(request, FIXTURE)
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const context = await newUserContext(browser, MEMBER)
  try {
    const member = await context.newPage()
    await member.addInitScript(() => {
      localStorage.setItem('e2e-skip-onboarding', 'true')
      localStorage.setItem('i18n-language', 'en')
    })
    await member.setViewportSize({ width: 390, height: 844 })

    // When the member opens Missing names
    await member.goto('/settings/household/names')

    // Then the proposal shows as text, with the read-only note
    await expect(member.getByText('牛奶', { exact: true })).toBeVisible()
    await expect(
      member.getByText(
        'Only a household owner or manager can add or change these.',
      ),
    ).toBeVisible()
    // And there is no field and no Approve
    await expect(member.getByRole('textbox')).toHaveCount(0)
    await expect(member.getByRole('button', { name: /^Approve/ })).toHaveCount(
      0,
    )
    // And no accessibility violations (a11y.spec.ts does not run in cloud)
    await injectAxe(member)
    await checkA11y(member, undefined, AXE_OPTIONS)
  } finally {
    await context.close()
  }

  // And nothing was written
  const { item } = await makeGql(request)<{
    item: { names: { lang: string; value: string }[] } | null
  }>(ITEM_NAMES, { id: MILK })
  expect(item?.names).toEqual([{ lang: 'en', value: 'Milk' }])
})
