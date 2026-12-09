import { expect, type Page, test } from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { ensureCloudHomeLocation, seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import { expectSaveDone } from '../helpers/saveDone'
import { newUserContext } from '../helpers/userContext'
import { ItemPage } from '../pages/ItemPage'
import { makeGql } from '../utils/cloud'

// Descriptions in Settings, notes plan PR 6 (design
// docs/global/notes/2026-12-07-notes-design.md, sections 10.5, 10.7, 12.2).
//
// RUNS IN BOTH PROJECTS (local and cloud); the member test is cloud only.
// Not in `NEON_SPECS`: one write at a time, no lock race, no socket.
//
// Every write is read back from the BACKEND (IndexedDB in local, GraphQL in
// cloud): the field shows the typed text before anything is saved.
//
// What lets each test fail:
// - Test 1: the vendor has no description before. Only a save that sends it
//   stores it, and only the list's line shows it as one line (the text has a
//   line break).
// - Test 2: the member's field must be read only AND show the text, so a
//   page that hid the field, or let a member type, fails.
// - Test 3: the item has its text only in the OLD `note` field (local: a row
//   with `note` and no `description`; cloud: written by an old bundle through
//   `updateItem(note:)`). Only the reader that takes `description ?? note`
//   (local) or the server mirror (cloud) shows it as the Description.

const MEMBER = `${E2E_SECOND_USER_ID}-descriptions-member`
const HOME = 'HOME'
const COSTCO = 'vendor-costco'
const MILK = 'item-milk'

const FIXTURE: Fixture = {
  locations: [{ key: HOME, name: 'My Home', isDefault: true }],
  vendors: [
    { id: COSTCO, name: 'Costco' },
    { id: 'vendor-iherb', name: 'iHerb' },
  ],
  items: [{ id: MILK, name: 'Milk' }],
  stocks: [
    { itemId: MILK, location: HOME, packedQuantity: 1, targetQuantity: 2 },
  ],
  shelves: [],
  recipes: [],
}

const TYPED = 'Bulk buys only.\nBring the member card.'
const STORED = TYPED
const SHOWN = 'Bulk buys only. Bring the member card.'

const isCloud = (baseURL: string | undefined) => baseURL === CLOUD_WEB_URL

async function seed(
  page: Page,
  request: Parameters<typeof seedCloudFixture>[0],
  baseURL: string | undefined,
) {
  if (isCloud(baseURL)) await seedCloudFixture(request, FIXTURE)
  else await seedLocalFixture(page, FIXTURE)
}

async function readVendorDescription(
  page: Page,
  request: Parameters<typeof makeGql>[0],
  baseURL: string | undefined,
): Promise<string | null | undefined> {
  if (isCloud(baseURL)) {
    const { vendors } = await makeGql(request)<{
      vendors: { id: string; description: string | null }[]
    }>('query { vendors { id description } }')
    return vendors.find((v) => v.id === COSTCO)?.description
  }
  const rows = await readRows(page, 'vendors')
  return rows.find((r) => r.id === COSTCO)?.description as string | undefined
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (isCloud(baseURL)) {
    await cleanupCloudData(request, [E2E_USER_ID, MEMBER])
  }
})

test.afterEach(async ({ page, baseURL }) => {
  if (isCloud(baseURL)) return
  await page.goto('/')
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    await Promise.all(
      dbs.map(
        ({ name }) =>
          new Promise<void>((resolve) => {
            if (!name) return resolve()
            const req = indexedDB.deleteDatabase(name)
            req.onsuccess = () => resolve()
            req.onerror = () => resolve()
            req.onblocked = () => resolve()
          }),
      ),
    )
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can add a description on a vendor Info tab and see it in Settings › Vendors', async ({
  page,
  request,
  baseURL,
}) => {
  // Given a vendor with no description
  await seed(page, request, baseURL)
  await page.goto(`/settings/household/vendors/${COSTCO}`)
  const field = page.getByRole('textbox', { name: 'Description' })
  await expect(field).toHaveValue('')

  // When the user writes a description of two lines and presses Save
  await field.fill(TYPED)
  await expect(page.getByText('38 / 1000')).toBeVisible()
  await page.getByRole('button', { name: 'Save' }).click()
  await expectSaveDone(page)

  // Then the backend holds it
  await expect
    .poll(() => readVendorDescription(page, request, baseURL))
    .toBe(STORED)

  // And the Vendors list shows it as one muted line under the name
  await page.goto('/settings/household/vendors')
  await expect(page.getByText(SHOWN)).toBeVisible()
  // iHerb has none: one line on the page
  await expect(page.locator('[data-description-line]')).toHaveCount(1)
})

test('household member sees a vendor description read only', async ({
  browser,
  request,
  baseURL,
  page,
}) => {
  test.skip(!isCloud(baseURL), 'Local mode has no household roles')
  // Given the owner's vendor with a description
  await seed(page, request, baseURL)
  const home = await ensureCloudHomeLocation(request)

  await makeGql(request)(
    `mutation ($id: ID!, $d: String) { updateVendor(id: $id, description: $d) { id } }`,
    { id: COSTCO, d: TYPED },
  )
  // And a household member (added BEFORE their first request)
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: home.id, role: 'participant' }],
  })
  const context = await newUserContext(browser, MEMBER)
  try {
    const memberPage = await context.newPage()

    // When the member opens the vendor's Info tab
    await memberPage.goto(`/settings/household/vendors/${COSTCO}`)

    // Then the read-only note shows (the role has loaded), and the
    // description is there, read only, with no Save
    await expect(
      memberPage.getByText(
        'Only a household owner or manager can change this.',
      ),
    ).toBeVisible()
    const field = memberPage.getByRole('textbox', { name: 'Description' })
    await expect(field).toHaveValue(STORED)
    await expect(field).toHaveAttribute('readonly', '')
    await expect(memberPage.getByRole('button', { name: 'Save' })).toHaveCount(
      0,
    )

    // And the Vendors list shows the line to the member too
    await memberPage.goto('/settings/household/vendors')
    await expect(memberPage.getByText(SHOWN)).toBeVisible()
  } finally {
    await context.close()
  }
})

// Design guide, *Read only, never hidden* (2026-12-09). A tag type has no page
// of its own, so a member reads it with View: the whole description, read
// only. What lets it fail: the list shows the description cut to one line,
// so only the dialog holds the full text, and only a View button opens it.
for (const theme of ['light', 'dark'] as const) {
  test(`household member can view a tag type read only (${theme})`, async ({
    browser,
    request,
    baseURL,
    page,
  }) => {
    test.skip(!isCloud(baseURL), 'Local mode has no household roles')
    await seed(page, request, baseURL)
    const home = await ensureCloudHomeLocation(request)
    const LONG =
      'Where the item is kept at home. Cold things go in the fridge on the left, frozen things in the big freezer under the stairs.'
    await makeGql(request)(
      `mutation ($d: String) { createTagType(name: "Storage", color: "blue", description: $d) { id } }`,
      { d: LONG },
    )
    await addHouseholdMember(request, {
      ownerUserId: E2E_USER_ID,
      memberUserId: MEMBER,
      householdRole: 'member',
      locations: [{ locationId: home.id, role: 'participant' }],
    })
    const context = await newUserContext(
      browser,
      MEMBER,
      theme === 'dark' ? [{ name: 'theme-preference', value: 'dark' }] : [],
    )
    try {
      const memberPage = await context.newPage()
      await memberPage.setViewportSize({ width: 390, height: 844 })
      await memberPage.goto('/settings/household/tags')

      // When the member presses View on the tag type
      await memberPage.getByRole('button', { name: 'View Storage' }).click()

      // Then the dialog shows the full description, read only, and no Save
      const dialog = memberPage.getByRole('dialog', { name: 'Tag Type' })
      const field = dialog.getByRole('textbox', { name: 'Description' })
      await expect(field).toHaveValue(LONG)
      await expect(field).toHaveAttribute('readonly', '')
      await expect(dialog.getByRole('button', { name: 'Save' })).toHaveCount(0)
      await expect(dialog.getByRole('button', { name: 'Done' })).toBeVisible()
      await injectAxe(memberPage)
      await checkDialogA11y(memberPage, '[role="dialog"]')

      // And Done closes it
      await dialog.getByRole('button', { name: 'Done' }).click()
      await expect(dialog).toHaveCount(0)
    } finally {
      await context.close()
    }
  })
}

test("user sees an item's old note as its Description", async ({
  page,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)
  if (isCloud(baseURL)) {
    // An old bundle writes `note`; the server mirrors it to `description`
    await makeGql(request)(
      `mutation ($id: ID!) { updateItem(id: $id, input: { note: "Lactose-free for Mia" }) { id } }`,
      { id: MILK },
    )
  } else {
    // A row as an old app left it: `note` and no `description`
    await page.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('items', 'readwrite')
        const store = tx.objectStore('items')
        const get = store.get(id)
        get.onsuccess = () => {
          const row = { ...get.result, note: 'Lactose-free for Mia' }
          delete row.description
          store.put(row)
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
      db.close()
    }, MILK)
  }

  // When the user opens the item's Info tab
  await page.goto(`/items/${MILK}`)

  // Then the old note shows as the Description
  await expect(new ItemPage(page).getDescriptionInput()).toHaveValue(
    'Lactose-free for Mia',
  )
})

// Axe, light and dark, at 390 × 844 (design 10.7). `a11y.spec.ts` does not
// run in cloud, so these scans run in both projects here.
for (const theme of ['light', 'dark'] as const) {
  test(`descriptions a11y (${theme}): the Vendors list and a vendor Info tab`, async ({
    page,
    request,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    if (theme === 'dark') {
      await page.addInitScript(() => {
        localStorage.setItem('theme-preference', 'dark')
      })
    }
    await seed(page, request, baseURL)
    if (isCloud(baseURL)) {
      await makeGql(request)(
        `mutation ($id: ID!, $d: String) { updateVendor(id: $id, description: $d) { id } }`,
        { id: COSTCO, d: TYPED },
      )
    } else {
      await page.goto(`/settings/household/vendors/${COSTCO}`)
      await page.getByRole('textbox', { name: 'Description' }).fill(TYPED)
      await page.getByRole('button', { name: 'Save' }).click()
      await expectSaveDone(page)
    }

    // The list with a description line
    await page.goto('/settings/household/vendors')
    await expect(page.getByText(SHOWN)).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)

    // The Info tab with the field and its counter
    await page.goto(`/settings/household/vendors/${COSTCO}`)
    await expect(
      page.getByRole('textbox', { name: 'Description' }),
    ).toHaveValue(STORED)
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}
