import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { checkDialogA11y } from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import { readStockAt } from '../helpers/stockReadback'
import { newUserContext } from '../helpers/userContext'
import { ItemPage } from '../pages/ItemPage'
import { PantryPage } from '../pages/PantryPage'
import { makeGql } from '../utils/cloud'

// Bulk edit items from the pantry, task B.9 (plan
// docs/features/items/2026-12-05-bulk-edit-items-plan.md, design
// docs/features/items/2026-12-05-bulk-edit-items-design.md).
//
// RUNS IN BOTH PROJECTS. The fixture is plain data (helpers/fixture.ts). In
// cloud the web sends `bulkUpdateItems` to the server of this branch; the
// server alone is covered by `bulk-update-items-api.spec.ts`.
//
// NOT IN THE NEON LIST (e2e/neonSpecs.ts): every test sends one write and
// waits for it, with no second writer. `bulk-update-items-api.spec.ts` runs
// the same transaction on Neon.
//
// | Test | What it proves |
// |------|----------------|
// | 1 | Jam picked, hidden by a search, then the Select all shown checkbox: 3 picks (O3); Consumable off; the converted amounts step shows Rice at both locations; the confirm names all 3; read back |
// | 2 | Flour (g) + Milk (ml): Target off with the note; Jam + Tea (packs): Target 6, read back |
// | 3 | Jam + Rice: Target and Refill Mixed; only Refill changes; every other number and setting is read back unchanged |
// | 4 | the shelf view: the title row holds no item toolbar button; Active here off for 2 items, read back |
// | 5 | local only: 201 items, the Select all shown checkbox: Edit off with the 200 note; 200: Edit on |
// | 6 | cloud only: a household member who participates here sees "At My Home" only, passes an axe scan, sets Target 7 for 2 items |
// | 7 | local only: at 1280, 390, 360 and 320 px every button of the two header rows is painted, and at 320 and 1280 px every button of the Select mode bar too (Cancel, Edit; bulk edit polish BP2, BP10) |
// | 8 | local only: the Select mode bar is in place of row 1; Esc closes the dialog first, clears the search text first, then ends Select mode with the focus on the Select toggle (BP7, BP11, BP12) |
// | 9 | local only: Cancel and Edit are 32px named icons at 390 px, and show their text at 1280 px (the top bar rule, select-all checkbox design) |
// | 10 | local only: the Select all shown checkbox is unchecked, mixed, then checked; with a search, a press unpicks only the shown items; off when nothing is shown |
// | 11 | local only: 40 items at 390 px: the checkbox stays in the same place while the list scrolls to its end, and lines up with the item checkboxes |
// | 12 | local only: with the filters, the search and Select mode open, each subrow under row 2 starts with one painted 1px line, and no line follows another (toolbar subrow lines design) |
// | 13 | Jam 2, Rice 2 + 0.5 opened, Tea 3: Packed is Mixed; set to 3 for all three; the confirm has the log note; read back: three rows hold 3 packs, Jam and Rice get ONE stock count row each (+1), Tea none; Jam's Log tab shows the row (bulk edit polish PR C) |
// | 14 | tags and vendors (issue #715): Jam and Rice picked; each section is one row with "No changes" and an Edit button; the child dialog shows ticked, a dash and empty; Cancel drops a pick; Done keeps Grain added and Breakfast removed (summary, focus back on Edit tags); Market added in the vendors child; Sweet and Costco not touched; read back: each picked item's lists, and Tea (not picked) unchanged |
//
// What the tests can tell apart:
// - Every write is read back from the BACKEND (IndexedDB in local, GraphQL in
//   cloud), not only from the page: the dialog shows typed values before any
//   write.
// - Jam is picked, then hidden by a search, then "Select all shown" adds the
//   two shown items. Code that dropped hidden picks (owner answer O3) edits 2
//   items, not 3.
// - Rice has opened stock and FRACTIONAL numbers at My Home AND at Office.
//   Code that converted only the active location would leave Office at 3.5.
// - Jam and Rice have DIFFERENT targets, so a write that sent the unchanged
//   Target (Mixed) would change at least one of them.
// - Flour (g) and Milk (ml) are tracked in different units, so Target is off;
//   Jam and Tea are both counted in packs, so Target is on.

const HOME = 'HOME'
const OFFICE = 'OFFICE'
const JAM = 'aaaaaaaa-b0e1-0000-0000-000000000001'
const RICE = 'aaaaaaaa-b0e1-0000-0000-000000000002'
const FLOUR = 'aaaaaaaa-b0e1-0000-0000-000000000003'
const MILK = 'aaaaaaaa-b0e1-0000-0000-000000000004'
const TEA = 'aaaaaaaa-b0e1-0000-0000-000000000005'
const SHELF = 'aaaaaaaa-b0e1-0000-0000-0000000000f1'

/** A household member who participates at My Home, cloud test 6. */
const MEMBER = `${E2E_SECOND_USER_ID}-bulk-edit-member`

const FIXTURE: Fixture = {
  locations: [
    // Keep the default location first (e2e/CLAUDE.md, "Location order is
    // assigned differently in the two modes").
    { key: HOME, name: 'My Home', isDefault: true },
    { key: OFFICE, name: 'Office' },
  ],
  vendors: [],
  items: [
    { id: JAM, name: 'Jam' },
    { id: RICE, name: 'Rice' },
    {
      id: FLOUR,
      name: 'Flour',
      targetUnit: 'measurement',
      measurementUnit: 'g',
      amountPerPackage: 1000,
      consumeAmount: 100,
    },
    {
      id: MILK,
      name: 'Milk',
      targetUnit: 'measurement',
      measurementUnit: 'ml',
      amountPerPackage: 500,
      consumeAmount: 100,
    },
    { id: TEA, name: 'Tea' },
  ],
  stocks: [
    {
      itemId: JAM,
      location: HOME,
      packedQuantity: 2,
      targetQuantity: 4,
      refillThreshold: 1,
      isActive: true,
    },
    {
      itemId: RICE,
      location: HOME,
      packedQuantity: 2,
      unpackedQuantity: 0.5,
      targetQuantity: 2.5,
      refillThreshold: 1.5,
      isActive: true,
    },
    // The OTHER location: the pantry never shows it, so only the converted
    // amounts step can change these numbers.
    {
      itemId: RICE,
      location: OFFICE,
      packedQuantity: 1,
      unpackedQuantity: 0.5,
      targetQuantity: 3.5,
      refillThreshold: 0.5,
      isActive: true,
    },
    {
      itemId: FLOUR,
      location: HOME,
      packedQuantity: 1,
      targetQuantity: 2000,
      refillThreshold: 500,
      isActive: true,
    },
    {
      itemId: MILK,
      location: HOME,
      packedQuantity: 2,
      targetQuantity: 1000,
      refillThreshold: 500,
      isActive: true,
    },
    {
      itemId: TEA,
      location: HOME,
      packedQuantity: 3,
      targetQuantity: 5,
      refillThreshold: 1,
      isActive: true,
    },
  ],
  shelves: [
    {
      id: SHELF,
      name: 'Breakfast',
      type: 'selection',
      order: 0,
      itemIds: [JAM, TEA],
    },
  ],
  recipes: [],
}

async function seedFixture(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  fixture: Fixture = FIXTURE,
): Promise<Record<string, string>> {
  if (baseURL === CLOUD_WEB_URL) return seedCloudFixture(request, fixture)
  return seedLocalFixture(page, fixture)
}

type ItemRow = { consumable: boolean; targetUnit: string }

/** The item's Consumable switch and tracking unit, from the backend. */
async function readItem(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
): Promise<ItemRow | undefined> {
  if (baseURL === CLOUD_WEB_URL) {
    const { item } = await makeGql(request)<{ item: ItemRow | null }>(
      'query ($id: ID!) { item(id: $id) { consumable targetUnit } }',
      { id: itemId },
    )
    return item ?? undefined
  }
  const row = (await readRows(page, 'items')).find((r) => r.id === itemId)
  if (!row) return undefined
  return {
    // A seeded local row has no `consumable` key: consumable (the product
    // default, `isConsumable`).
    consumable: row.consumable !== false,
    targetUnit: (row.targetUnit as string | undefined) ?? 'package',
  }
}

/** The stock numbers of one row, for a `toEqual`. */
async function stockNumbers(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
  locationId: string,
) {
  const row = await readStockAt(page, request, baseURL, itemId, locationId)
  if (!row) return undefined
  return {
    packedQuantity: row.packedQuantity,
    unpackedQuantity: row.unpackedQuantity,
    targetQuantity: row.targetQuantity,
    refillThreshold: row.refillThreshold,
  }
}

type LogRow = { delta: number; quantity: number; logKey: string | null }

/** The stock count rows of one item at one location, from the backend. */
async function stockCountLogs(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
  locationId: string,
): Promise<{ delta: number; quantity: number }[]> {
  let rows: LogRow[]
  if (baseURL === CLOUD_WEB_URL) {
    const { itemLogs } = await makeGql(request)<{ itemLogs: LogRow[] }>(
      'query ($itemId: ID!, $locationId: ID!) { itemLogs(itemId: $itemId, locationId: $locationId) { delta quantity logKey } }',
      { itemId, locationId },
    )
    rows = itemLogs
  } else {
    rows = (await readRows(page, 'inventoryLogs'))
      .filter((r) => r.itemId === itemId && r.locationId === locationId)
      .map((r) => ({
        delta: r.delta as number,
        quantity: r.quantity as number,
        logKey: (r.logKey as string | undefined) ?? null,
      }))
  }
  return rows
    .filter((r) => r.logKey === 'stockCount')
    .map(({ delta, quantity }) => ({ delta, quantity }))
}

/** A CSS selector for the open dialog named `name` (Radix ids hold `:`). */
async function dialogSelector(page: Page, name: RegExp): Promise<string> {
  const id = await page.getByRole('dialog', { name }).getAttribute('id')
  if (!id) throw new Error(`dialog "${name}" has no id`)
  return `[id="${id}"]`
}

const contexts: BrowserContext[] = []

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    // The only cleanup of each test (E2E speed plan, decision D7). The
    // member is listed for test 6; for the other tests it has no rows.
    await cleanupCloudData(request, [MEMBER, E2E_USER_ID])
  }
})

test.afterEach(async ({ page, baseURL }) => {
  for (const context of contexts.splice(0)) await context.close()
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

test('user can mark 3 items not consumable, one of them hidden by a search', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(90000)
  // Given Jam, Rice (opened stock, fractional numbers at My Home and at
  // Office) and Flour (tracked in g), all consumable
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const office = locationIds[OFFICE] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Jam')).toBeVisible()

  // When the user starts Select mode and picks Jam
  await pantry.getSelectButton().click()
  await expect(pantry.getSelectButton()).toHaveAttribute('aria-pressed', 'true')
  await pantry.getSelectCheckbox('Jam').check()
  await expect(pantry.getSelectBar()).toContainText('1 selected')

  // And searches for "r", which hides Jam, then presses Select all shown
  await pantry.openSearch()
  await page.getByPlaceholder('Search items...').fill('r')
  await expect(pantry.getSelectCheckbox('Rice')).toBeVisible()
  await expect(pantry.getSelectCheckbox('Jam')).toHaveCount(0)
  await pantry.selectAllShown()

  // Then the hidden pick stays: 3 selected (owner answer O3)
  await expect(pantry.getSelectBar()).toContainText('3 selected')

  // When the user opens Edit and turns Consumable off
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()
  await expect(dialog).toHaveAccessibleName('Edit 3 items')
  const consumable = dialog.getByRole('switch', { name: 'Consumable' })
  await expect(consumable).toBeChecked()
  await consumable.click()
  await expect(consumable).not.toBeChecked()

  // Then the numbers are off until Consumable is saved (design B12)
  await expect(
    dialog.getByText('Change Consumable first. Then change the numbers.'),
  ).toHaveCount(2)
  await expect(
    dialog.getByRole('spinbutton', { name: /^Target quantity/ }),
  ).toBeDisabled()

  // When the user presses Update
  await pantry.submitBulkEdit()

  // Then the converted amounts step lists Rice, with both locations
  const conversions = pantry.getBulkConversionsDialog()
  await expect(conversions).toBeVisible()
  const rice = conversions.getByRole('region', { name: 'Rice' })
  await expect(rice).toBeVisible()
  await expect(
    rice.getByRole('spinbutton', { name: 'New target quantity at Office' }),
  ).toHaveValue('4')
  await expect(
    rice.getByRole('spinbutton', { name: 'New target quantity at My Home' }),
  ).toHaveValue('3')
  await expect(
    rice.getByRole('row').filter({ hasText: 'Office' }),
  ).toContainText('0.5 → 0')
  // And Flour, which moves from g to packs
  await expect(conversions.getByRole('region', { name: 'Flour' })).toBeVisible()

  // When the user types 6 as Rice's new target at Office and presses Next
  await rice
    .getByRole('spinbutton', { name: 'New target quantity at Office' })
    .fill('6')
  await conversions.getByRole('button', { name: 'Next', exact: true }).click()

  // Then the confirm names every picked item, Jam too
  const confirm = pantry.getBulkConfirmDialog()
  await expect(confirm).toHaveAccessibleName('Change 3 items?')
  const names = confirm.getByRole('list', { name: 'Items to change' })
  // (in the order of the list, so compare them sorted)
  await expect(names.getByRole('listitem')).toHaveCount(3)
  expect(
    (await names.getByRole('listitem').allTextContents())
      .map((name) => name.toLowerCase())
      .sort(),
  ).toEqual(['flour', 'jam', 'rice'])

  // When the user applies
  await pantry.applyBulkEdit()

  // Then all three items are not consumable
  for (const id of [JAM, RICE, FLOUR]) {
    await expect
      .poll(
        async () => (await readItem(page, request, baseURL, id))?.consumable,
      )
      .toBe(false)
  }
  // And Rice is in whole packs at both locations, with the typed 6 at Office
  expect(await stockNumbers(page, request, baseURL, RICE, home)).toEqual({
    packedQuantity: 2,
    unpackedQuantity: 0,
    targetQuantity: 3,
    refillThreshold: 2,
  })
  expect(await stockNumbers(page, request, baseURL, RICE, office)).toEqual({
    packedQuantity: 1,
    unpackedQuantity: 0,
    targetQuantity: 6,
    refillThreshold: 1,
  })
  // And Flour counts packs now: 2000 g is 2 packs, 500 g rounds up to 1
  expect((await readItem(page, request, baseURL, FLOUR))?.targetUnit).toBe(
    'package',
  )
  expect(await stockNumbers(page, request, baseURL, FLOUR, home)).toMatchObject(
    { targetQuantity: 2, refillThreshold: 1 },
  )
  // And Jam's numbers did not change
  expect(await stockNumbers(page, request, baseURL, JAM, home)).toEqual({
    packedQuantity: 2,
    unpackedQuantity: 0,
    targetQuantity: 4,
    refillThreshold: 1,
  })
})

test('user can set Target for items counted in packs, but not for g and ml together', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Flour (g), Milk (ml), Jam and Tea (both counted in packs)
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Flour')).toBeVisible()

  // When the user picks Flour and Milk and opens Edit
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Flour').check()
  await pantry.getSelectCheckbox('Milk').check()
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()
  await expect(dialog).toHaveAccessibleName('Edit 2 items')

  // Then Target is off, with the note (design B10)
  await expect(
    dialog.getByText(/^These items are tracked in different units\./).first(),
  ).toBeVisible()
  await expect(
    dialog.getByRole('spinbutton', { name: /^Target quantity/ }),
  ).toBeDisabled()

  // When the user closes the dialog and picks Jam and Tea instead
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await pantry.getSelectCheckbox('Flour').uncheck()
  await pantry.getSelectCheckbox('Milk').uncheck()
  await pantry.getSelectCheckbox('Jam').check()
  await pantry.getSelectCheckbox('Tea').check()
  await pantry.getBulkEditButton().click()

  // Then Target is on, counted in packs
  const target = dialog.getByRole('spinbutton', {
    name: 'Target quantity (packs)',
  })
  await expect(target).toBeEnabled()

  // When the user sets Target to 6, Update, Apply
  await target.fill('6')
  await pantry.submitBulkEdit()
  await expect(pantry.getBulkConfirmDialog()).toHaveAccessibleName(
    'Change 2 items?',
  )
  await pantry.applyBulkEdit()

  // Then both items have a target of 6 at My Home, and the rest is unchanged
  await expect
    .poll(
      async () =>
        (await stockNumbers(page, request, baseURL, JAM, home))?.targetQuantity,
    )
    .toBe(6)
  expect(await stockNumbers(page, request, baseURL, TEA, home)).toEqual({
    packedQuantity: 3,
    unpackedQuantity: 0,
    targetQuantity: 6,
    refillThreshold: 1,
  })
  expect(
    (await stockNumbers(page, request, baseURL, FLOUR, home))?.targetQuantity,
  ).toBe(2000)
})

test('user sees Mixed and changes only Refill, and the other fields stay', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Jam (target 4, refill 1) and Rice (target 2.5, refill 1.5)
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Jam')).toBeVisible()

  // When the user picks both and opens Edit
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  await pantry.getSelectCheckbox('Rice').check()
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()

  // Then Target and Refill show Mixed, and the field is empty
  const target = dialog.getByRole('spinbutton', { name: /^Target quantity/ })
  const refill = dialog.getByRole('spinbutton', { name: /^Refill threshold/ })
  await expect(target).toHaveAccessibleDescription(/Mixed/)
  await expect(target).toHaveValue('')
  await expect(refill).toHaveAccessibleDescription(/Mixed/)

  // When the user sets only Refill to 2
  await refill.fill('2')
  await expect(
    dialog.getByRole('button', { name: 'Reset Refill threshold' }),
  ).toBeVisible()
  await pantry.submitBulkEdit()

  // Then the confirm lists Refill only, at My Home
  const confirm = pantry.getBulkConfirmDialog()
  await expect(confirm).toContainText('Changes at My Home only')
  await expect(confirm).toContainText('Refill threshold')
  await expect(confirm).not.toContainText('Target quantity')
  await pantry.applyBulkEdit()

  // Then both refills are 2, and every other number and setting is unchanged
  await expect
    .poll(() => stockNumbers(page, request, baseURL, JAM, home))
    .toEqual({
      packedQuantity: 2,
      unpackedQuantity: 0,
      targetQuantity: 4,
      refillThreshold: 2,
    })
  expect(await stockNumbers(page, request, baseURL, RICE, home)).toEqual({
    packedQuantity: 2,
    unpackedQuantity: 0.5,
    targetQuantity: 2.5,
    refillThreshold: 2,
  })
  expect(await readItem(page, request, baseURL, RICE)).toEqual({
    consumable: true,
    targetUnit: 'package',
  })
  expect((await readStockAt(page, request, baseURL, JAM, home))?.isActive).toBe(
    true,
  )
})

test('user can bulk edit from a shelf, with the item toolbar in the second row', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given the Breakfast shelf with Jam and Tea, both active at My Home
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const pantry = new PantryPage(page)
  await page.goto(`/?groupBy=shelf&id=${SHELF}`)

  // Then the title row holds the title, and the item toolbar is below it
  const title = pantry.getDetailHeading('Breakfast')
  await expect(title).toBeVisible()
  const titleRow = title.locator('xpath=..')
  await expect(pantry.getSelectButton()).toBeVisible()
  await expect(titleRow.getByRole('button', { name: 'Select' })).toHaveCount(0)
  await expect(
    titleRow.getByRole('button', { name: 'Toggle search' }),
  ).toHaveCount(0)

  // When the user picks both items and turns Active here off
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  await pantry.getSelectCheckbox('Tea').check()
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()
  const active = dialog.getByRole('switch', { name: 'Active at My Home' })
  await expect(active).toBeChecked()
  await active.click()
  await pantry.submitBulkEdit()
  await expect(pantry.getBulkConfirmDialog()).toContainText('Active at My Home')
  await pantry.applyBulkEdit()

  // Then both items are inactive at My Home, with their numbers kept
  await expect
    .poll(
      async () =>
        (await readStockAt(page, request, baseURL, JAM, home))?.isActive,
    )
    .toBe(false)
  const tea = await readStockAt(page, request, baseURL, TEA, home)
  expect(tea?.isActive).toBe(false)
  expect(tea?.targetQuantity).toBe(5)
})

test('user cannot edit more than 200 items at once', async ({
  page,
  baseURL,
}) => {
  test.skip(baseURL === CLOUD_WEB_URL, 'local mode only: the seed is fast')
  test.setTimeout(90000)
  // Given 201 items stocked at My Home
  const many: Fixture = {
    locations: [{ key: HOME, name: 'My Home', isDefault: true }],
    vendors: [],
    items: Array.from({ length: 201 }, (_, i) => ({
      id: `aaaaaaaa-b0e1-0000-0001-${String(i).padStart(12, '0')}`,
      name: `Item ${String(i).padStart(3, '0')}`,
    })),
    stocks: Array.from({ length: 201 }, (_, i) => ({
      itemId: `aaaaaaaa-b0e1-0000-0001-${String(i).padStart(12, '0')}`,
      location: HOME,
      isActive: true,
    })),
    shelves: [],
    recipes: [],
  }
  await seedLocalFixture(page, many)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Item 000')).toBeVisible()

  // When the user selects all 201 shown items
  await pantry.getSelectButton().click()
  await pantry.selectAllShown()

  // Then Edit is off, with the note
  await expect(pantry.getSelectBar()).toContainText('201 selected')
  await expect(pantry.getBulkEditButton()).toBeDisabled()
  await expect(pantry.getBulkEditButton()).toHaveAccessibleDescription(
    'You can edit up to 200 items at once.',
  )

  // When the user takes one item out, Edit is on again
  await pantry.getSelectCheckbox('Item 000').uncheck()
  await expect(pantry.getSelectBar()).toContainText('200 selected')
  await expect(pantry.getBulkEditButton()).toBeEnabled()
})

test('household member changes only the numbers at their location', async ({
  browser,
  request,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'cloud mode only')
  test.setTimeout(90000)
  // Given the owner's household, and a household member who participates
  // at My Home. The member is added BEFORE their first request (the 409
  // rule of `addHouseholdMember`).
  const locationIds = await seedCloudFixture(request, FIXTURE)
  const home = locationIds[HOME] as string
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'participant' }],
  })
  const context = await newUserContext(browser, MEMBER, [
    { name: 'active-location-id:cloud', value: home },
  ])
  contexts.push(context)
  const page = await context.newPage()
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Jam')).toBeVisible()

  // When the member picks Jam and Tea and opens Edit
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  await pantry.getSelectCheckbox('Tea').check()
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()

  // Then they see "At My Home" with the note, and no item settings (a
  // present thing first, so the absence is not an empty dialog)
  const target = dialog.getByRole('spinbutton', {
    name: 'Target quantity (packs)',
  })
  await expect(target).toBeEnabled()
  await expect(
    dialog.getByRole('heading', { name: 'At My Home only' }),
  ).toBeVisible()
  await expect(
    dialog.getByText(
      'Only a household owner or manager can change item settings.',
    ),
  ).toBeVisible()
  await expect(
    dialog.getByRole('switch', { name: 'Active at My Home' }),
  ).toBeVisible()
  await expect(dialog.getByRole('switch', { name: 'Consumable' })).toHaveCount(
    0,
  )
  await expect(
    dialog.getByRole('heading', { name: 'Stock settings' }),
  ).toHaveCount(0)

  // And the member view passes the axe scan (a11y.spec.ts does not run in
  // cloud). The dialog has a filled primary button: `checkDialogA11y`.
  await injectAxe(page)
  await checkDialogA11y(page, await dialogSelector(page, /^Edit 2 items$/))

  // When the member sets Target to 7, Update, Apply
  await target.fill('7')
  await pantry.submitBulkEdit()
  await pantry.applyBulkEdit()

  // Then both targets are 7 at My Home, and the items are still consumable
  await expect
    .poll(
      async () =>
        (await stockNumbers(page, request, baseURL, JAM, home))?.targetQuantity,
    )
    .toBe(7)
  expect(
    (await stockNumbers(page, request, baseURL, TEA, home))?.targetQuantity,
  ).toBe(7)
  expect((await readItem(page, request, baseURL, JAM))?.consumable).toBe(true)
})

/**
 * Every button in the element around `anchor` (found with `closest`), with
 * its box and whether its left and right edges are painted. A parent with
 * `overflow: hidden` that cuts a button off leaves another element there.
 */
async function paintedButtons(page: Page, anchor: string, container: string) {
  return page
    .getByRole('button', { name: anchor, exact: true })
    .first()
    .evaluate((start, selector) => {
      const root = start.closest(selector)
      if (!root) throw new Error(`no ${selector} around the button`)
      return [...root.querySelectorAll('button')]
        .filter((button) => button.getClientRects().length > 0)
        .map((button) => {
          const box = button.getBoundingClientRect()
          const y = box.top + box.height / 2
          const painted = (x: number) => {
            const hit = document.elementFromPoint(x, y)
            return !!hit && (hit === button || button.contains(hit))
          }
          return {
            name: button.getAttribute('aria-label') ?? button.textContent,
            left: Math.round(box.left),
            right: Math.round(box.right),
            ok:
              box.left >= 0 &&
              box.right <= window.innerWidth &&
              painted(box.left + 2) &&
              painted(box.right - 2),
          }
        })
    }, container)
}

test('user can reach every pantry toolbar button on a narrow phone', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'local mode only: the layout is the same',
  )
  test.setTimeout(60000)
  // Given the Pantry list: row 1 (switcher, view toggle, Add) and row 2
  // (sort, filters, search, view options ... Select)
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await pantry.navigateTo()
  await expect(pantry.getSelectButton()).toBeVisible()

  // Row 2 is the toolbar grid that holds the search button. Row 1 is the
  // row that holds Add.
  const row2Grid =
    '[class*="grid-cols-"]:has(> div > [aria-label="Toggle search"])'
  const clipped: string[] = []
  for (const width of [1280, 390, 360, 320]) {
    // When the screen is this wide (1280: desktop, the switcher is in the
    // sidebar)
    await page.setViewportSize({ width, height: 844 })

    // Then every button of both rows is inside the screen and painted
    const row2 = await paintedButtons(page, 'Toggle search', row2Grid)
    const row1 = await page
      .getByRole('button', { name: 'Add item' })
      .evaluate((add) => {
        const row = add.parentElement
        if (!row) throw new Error('no row 1')
        return [...row.querySelectorAll('button')]
          .filter((button) => button.getClientRects().length > 0)
          .map((button) => {
            const box = button.getBoundingClientRect()
            return {
              name: button.getAttribute('aria-label') ?? button.textContent,
              ok: box.left >= 0 && box.right <= window.innerWidth,
            }
          })
      })
    // Row 1 is above row 2
    const addBox = await page
      .getByRole('button', { name: 'Add item' })
      .boundingBox()
    const sortBox = await page
      .getByRole('button', { name: 'Sort by criteria' })
      .boundingBox()
    expect(addBox && sortBox && addBox.y < sortBox.y).toBe(true)
    test.info().annotations.push({
      type: `toolbar rows at ${width}px`,
      description: JSON.stringify({ row1, row2 }),
    })
    clipped.push(
      ...[...row1, ...row2]
        .filter((b) => !b.ok)
        .map((b) => `${width}px: ${b.name}`),
    )
  }
  // Row 2 holds the list buttons in groups (design guide, List Toolbars):
  // filters then search, the view options, and Select last on the right
  const row2Names = (await paintedButtons(page, 'Toggle search', row2Grid)).map(
    (b) => b.name,
  )
  expect(row2Names[row2Names.length - 1]).toBe('Select')
  expect(row2Names.indexOf('Toggle search')).toBe(
    row2Names.indexOf('Toggle filters') + 1,
  )
  expect(row2Names.indexOf('Toggle relations')).toBe(
    row2Names.indexOf('Toggle search') + 1,
  )

  // When Select mode is on at 320 px, with two picks
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  await pantry.getSelectCheckbox('Tea').check()
  await expect(pantry.getSelectBar()).toContainText('2 selected')

  // Then the bar (it may wrap to two lines on a phone) cuts off no button,
  // and it does not scroll sideways, on a phone and on desktop
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    const bar = await paintedButtons(page, 'Cancel', 'section')
    test.info().annotations.push({
      type: `Select mode bar at ${width}px`,
      description: JSON.stringify(bar),
    })
    expect(bar.map((b) => b.name)).toEqual(['Cancel', 'Edit'])
    clipped.push(
      ...bar.filter((b) => !b.ok).map((b) => `bar at ${width}px: ${b.name}`),
    )
    expect(
      await pantry
        .getSelectBar()
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true)
  }
  expect(clipped, 'clipped toolbar buttons').toEqual([])
})

test('user sees Cancel and Edit as named icons on a phone, with text on desktop', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'local mode only: the layout is the same',
  )
  // Given Select mode with one pick
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  const bar = pantry.getSelectBar()
  const buttons = [
    bar.getByRole('button', { name: 'Cancel', exact: true }),
    bar.getByRole('button', { name: 'Edit', exact: true }),
  ]

  // When the screen is a phone: each button is a 32px icon with its name,
  // and its text is not shown (the top bar rule)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [i, button] of buttons.entries()) {
    await expect(button).toBeVisible()
    await expect(button).toHaveAccessibleName(i === 0 ? 'Cancel' : 'Edit')
    await expect(button.locator('svg')).toBeVisible()
    await expect(button.locator('span')).toBeHidden()
    // No text is painted (innerText skips display: none)
    expect(
      await button.evaluate((b) => (b as HTMLElement).innerText.trim()),
    ).toBe('')
    expect((await button.boundingBox())?.width).toBe(32)
  }

  // When the screen is a desktop: the text shows next to the icon
  await page.setViewportSize({ width: 1280, height: 844 })
  for (const [i, button] of buttons.entries()) {
    await expect(button.locator('span')).toHaveText(i === 0 ? 'Cancel' : 'Edit')
    expect((await button.boundingBox())?.width).toBeGreaterThan(32)
  }
})

test('user sees the Select all shown checkbox unchecked, mixed, checked, and clears the shown picks', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'local mode only: no write, the same in both modes',
  )
  // Given the Pantry list in Select mode: Jam, Rice, Flour, Milk and Tea
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Jam')).toBeVisible()
  await pantry.getSelectButton().click()
  const all = pantry.getSelectAllCheckbox()
  const bar = pantry.getSelectBar()

  // Then nothing is picked: unchecked
  await expect(all).toHaveAttribute('aria-checked', 'false')

  // When Jam is picked: mixed
  await pantry.getSelectCheckbox('Jam').check()
  await expect(all).toHaveAttribute('aria-checked', 'mixed')

  // When the box is pressed: every shown item is picked, checked
  await all.click()
  await expect(bar).toContainText('5 selected')
  await expect(all).toHaveAttribute('aria-checked', 'true')

  // When a search for "r" shows Rice and Flour only, the box stays checked
  // (every SHOWN item is picked); a press unpicks the two shown items only
  await pantry.openSearch()
  await page.getByPlaceholder('Search items...').fill('r')
  await expect(pantry.getSelectCheckbox('Jam')).toHaveCount(0)
  await expect(pantry.getSelectCheckbox('Rice')).toBeVisible()
  await expect(all).toHaveAttribute('aria-checked', 'true')
  await all.click()

  // Then Jam, Milk and Tea, hidden by the search, stay picked (owner answer
  // O3), and the box is unchecked for the shown items
  await expect(bar).toContainText('3 selected')
  await expect(all).toHaveAttribute('aria-checked', 'false')
  await expect(pantry.getSelectCheckbox('Rice')).not.toBeChecked()
  await expect(pantry.getSelectCheckbox('Flour')).not.toBeChecked()

  // When the search matches nothing, the box is off
  await page.getByPlaceholder('Search items...').fill('zzz')
  await expect(pantry.getSelectCheckbox('Rice')).toHaveCount(0)
  await expect(all).toBeDisabled()
})

test('user sees the Select all shown checkbox stay on screen while the list scrolls', async ({
  page,
  baseURL,
}) => {
  test.skip(baseURL === CLOUD_WEB_URL, 'local mode only: the seed is fast')
  // Given 40 items, more than one screen on a phone
  const many: Fixture = {
    locations: [{ key: HOME, name: 'My Home', isDefault: true }],
    vendors: [],
    items: Array.from({ length: 40 }, (_, i) => ({
      id: `aaaaaaaa-b0e1-0000-0002-${String(i).padStart(12, '0')}`,
      name: `Item ${String(i).padStart(3, '0')}`,
    })),
    stocks: Array.from({ length: 40 }, (_, i) => ({
      itemId: `aaaaaaaa-b0e1-0000-0002-${String(i).padStart(12, '0')}`,
      location: HOME,
      isActive: true,
    })),
    shelves: [],
    recipes: [],
  }
  await seedLocalFixture(page, many)
  await page.setViewportSize({ width: 390, height: 844 })
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Item 000')).toBeVisible()
  await pantry.getSelectButton().click()
  const all = pantry.getSelectAllCheckbox()
  await expect(all).toBeInViewport()
  const before = await all.boundingBox()

  // When the list scrolls to its end
  await page
    .getByTestId('pantry-scroll')
    .evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(pantry.getSelectCheckbox('Item 039')).toBeInViewport()
  await expect(pantry.getSelectCheckbox('Item 000')).not.toBeInViewport()

  // Then the checkbox is still on screen, in the same place
  await expect(all).toBeInViewport()
  expect(await all.boundingBox()).toEqual(before)

  // And it lines up with the item checkboxes (the same left edge)
  const itemBox = await pantry.getSelectCheckbox('Item 039').boundingBox()
  expect(itemBox?.x).toBe(before?.x)
})

test('user sees one line above each subrow under row 2, and never two lines together', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'local mode only: the header markup is the same in both modes',
  )
  // Given the Pantry list in Select mode with the filters and the search open
  // (toolbar subrow lines design, docs/features/items/2026-12-05-toolbar-subrow-lines-design.md)
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Jam')).toBeVisible()
  await pantry.getSelectButton().click()
  await page.getByRole('button', { name: 'Toggle filters' }).click()
  await pantry.openSearch()
  await expect(page.getByPlaceholder('Search items...')).toBeVisible()
  await expect(page.getByText(/^Showing \d+ of \d+ items$/)).toBeVisible()

  // When the header's rows are read from the page, in order. A "line" is a
  // painted row 1px high (computed height and background colour)
  const rows = await pantry.getSelectAllCheckbox().evaluate((box) => {
    const header = box.parentElement?.parentElement as HTMLElement
    return Array.from(header.children).map((el) => {
      const style = getComputedStyle(el)
      return {
        line:
          el.getBoundingClientRect().height === 1 &&
          style.backgroundColor !== 'rgba(0, 0, 0, 0)',
        kind: el.querySelector('[role="checkbox"]')
          ? 'select all'
          : el.querySelector('input[placeholder="Search items..."]')
            ? 'search'
            : /^Showing \d+ of \d+ items/.test(el.textContent ?? '')
              ? 'status'
              : el.querySelector('[aria-label="Toggle filters"]')
                ? 'row 2'
                : 'other',
      }
    })
  })
  const kinds = rows.map((r) => (r.line ? 'line' : r.kind))

  // Then each subrow starts with one line: the filter row (the row before its
  // status), the search row and the select-all row. The header ends with one
  // line, and no line follows another line
  const at = (kind: string) => kinds.indexOf(kind)
  expect(kinds[at('status') - 2]).toBe('line')
  expect(kinds[at('search') - 1]).toBe('line')
  expect(kinds[at('select all') - 1]).toBe('line')
  expect(kinds[kinds.length - 1]).toBe('line')
  expect(kinds.filter((k) => k === 'line')).toHaveLength(4)
  kinds.forEach((k, i) => {
    if (k === 'line') expect(kinds[i + 1]).not.toBe('line')
  })
})

test('user sees the Select mode bar in place of row 1, and leaves Select mode with Esc', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'local mode only: no write, the same in both modes',
  )
  test.setTimeout(60000)
  // Given the Pantry list in Select mode, Jam picked
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  const add = page.getByRole('button', { name: 'Add item' })
  await expect(add).toBeVisible()
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  const bar = pantry.getSelectBar()
  await expect(bar).toContainText('1 selected')

  // Then the bar is at the top, above row 2, and row 1 (Add) is gone
  await expect(add).toHaveCount(0)
  const barBox = await bar.boundingBox()
  const sortBox = await page
    .getByRole('button', { name: 'Sort by criteria' })
    .boundingBox()
  expect(barBox && sortBox && barBox.y + barBox.height <= sortBox.y + 1).toBe(
    true,
  )

  // When the bulk edit dialog is open and Esc is pressed
  await pantry.getBulkEditButton().click()
  await expect(pantry.getBulkEditDialog()).toBeVisible()
  await page.keyboard.press('Escape')

  // Then only the dialog closes
  await expect(pantry.getBulkEditDialog()).toHaveCount(0)
  await expect(bar).toContainText('1 selected')

  // When text is typed in the search field and Esc is pressed
  await pantry.openSearch()
  const input = page.getByPlaceholder('Search items...')
  await input.fill('ja')
  await page.keyboard.press('Escape')

  // Then only the text is cleared
  await expect(input).toHaveValue('')
  await expect(bar).toBeVisible()

  // When Esc is pressed again, with the search empty
  await page.keyboard.press('Escape')

  // Then Select mode ends, row 1 is back, and the focus is on Select
  await expect(bar).toHaveCount(0)
  await expect(add).toBeVisible()
  await expect(pantry.getSelectButton()).toBeFocused()
  await expect(pantry.getSelectButton()).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('user can set Packed for 3 items, and each changed item gets one stock count row', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Jam (2 packs), Rice (2 packs and 0.5 opened) and Tea (3 packs)
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Jam')).toBeVisible()
  // The cloud seed writes its stock through `upsertItemStock`, which writes
  // a stock count row of its own; the local seed writes none. So the test
  // compares with the rows read now.
  const logsBefore = async (itemId: string) =>
    stockCountLogs(page, request, baseURL, itemId, home)
  const jamBefore = await logsBefore(JAM)
  const riceBefore = await logsBefore(RICE)
  const teaBefore = await logsBefore(TEA)

  // When the user picks the three and opens Edit
  await pantry.getSelectButton().click()
  for (const name of ['Jam', 'Rice', 'Tea']) {
    await pantry.getSelectCheckbox(name).check()
  }
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()

  // Then Packed is Mixed (2, 2, 3), above Target
  const packed = dialog.getByRole('spinbutton', { name: /^Packed/ })
  await expect(packed).toHaveAccessibleDescription(/Mixed/)
  await expect(packed).toHaveValue('')

  // When the user sets Packed to 3 and presses Update
  await packed.fill('3')
  await pantry.submitBulkEdit()

  // Then the confirm lists Packed at My Home, with the log note
  const confirm = pantry.getBulkConfirmDialog()
  await expect(confirm).toContainText('Changes at My Home only')
  await expect(confirm).toContainText('Packed')
  await expect(confirm).toContainText(
    'Each item whose amount changes gets a stock count entry in its log.',
  )
  await pantry.applyBulkEdit()

  // Then all three rows hold 3 packs; Rice keeps its opened 0.5
  await expect
    .poll(() => stockNumbers(page, request, baseURL, TEA, home))
    .toMatchObject({ packedQuantity: 3, unpackedQuantity: 0 })
  expect(await stockNumbers(page, request, baseURL, JAM, home)).toMatchObject({
    packedQuantity: 3,
  })
  expect(await stockNumbers(page, request, baseURL, RICE, home)).toMatchObject({
    packedQuantity: 3,
    unpackedQuantity: 0.5,
  })

  // And Jam and Rice each got ONE stock count row (+1); Tea, already at 3,
  // got none. The rows were written with the stock rows, so they are there
  // once the stock reads 3.
  const sameOrder = (rows: { delta: number; quantity: number }[]) =>
    [...rows].sort((a, b) => a.quantity - b.quantity || a.delta - b.delta)
  expect(sameOrder(await logsBefore(JAM))).toEqual(
    sameOrder([...jamBefore, { delta: 1, quantity: 3 }]),
  )
  expect(sameOrder(await logsBefore(RICE))).toEqual(
    sameOrder([...riceBefore, { delta: 1, quantity: 3.5 }]),
  )
  expect(sameOrder(await logsBefore(TEA))).toEqual(sameOrder(teaBefore))

  // And Jam's Log tab shows the new row first (newest first)
  await page.goto(`/items/${JAM}/log`)
  const entries = new ItemPage(page).getLogEntries()
  await expect(entries).toHaveCount(jamBefore.length + 1)
  await expect(entries.first()).toContainText('+1 pack')
  await expect(entries.first()).toContainText('Stock count')
})

test('user can give tags and vendors to the picked items and take them away', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Ids unique to this test: the cloud keeps the given ids, and other
  // specs seed tags and vendors too
  const SWEET = 'tag-b715-sweet'
  const BREAKFAST = 'tag-b715-breakfast'
  const GRAIN = 'tag-b715-grain'
  const COSTCO = 'vendor-b715-costco'
  const MARKET = 'vendor-b715-market'
  // Given Jam (Sweet, Breakfast; Costco), Rice (Breakfast) and Tea (Sweet,
  // not picked). Tea has Sweet so a write to every item would be seen
  const tagged: Record<string, { tagIds: string[]; vendorIds: string[] }> = {
    [JAM]: { tagIds: [SWEET, BREAKFAST], vendorIds: [COSTCO] },
    [RICE]: { tagIds: [BREAKFAST], vendorIds: [] },
    [TEA]: { tagIds: [SWEET], vendorIds: [] },
  }
  await seedFixture(page, request, baseURL, {
    ...FIXTURE,
    vendors: [
      { id: COSTCO, name: 'Costco' },
      { id: MARKET, name: 'Market' },
    ],
    tagTypes: [{ id: 'tagtype-b715-kind', name: 'Kind', color: 'blue' }],
    tags: [
      { id: SWEET, name: 'Sweet', typeId: 'tagtype-b715-kind' },
      { id: BREAKFAST, name: 'Breakfast', typeId: 'tagtype-b715-kind' },
      { id: GRAIN, name: 'Grain', typeId: 'tagtype-b715-kind' },
    ],
    items: FIXTURE.items.map((item) => ({ ...item, ...tagged[item.id] })),
  })
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Jam')).toBeVisible()

  // When the user picks Jam and Rice and opens Edit
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  await pantry.getSelectCheckbox('Rice').check()
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()

  // Then each section is one row: "No changes" and an Edit button
  const editTags = dialog.getByRole('button', { name: 'Edit tags' })
  const editVendors = dialog.getByRole('button', { name: 'Edit vendors' })
  await expect(editTags).toHaveAccessibleDescription('No changes')
  await expect(editVendors).toHaveAccessibleDescription('No changes')

  // When the user opens Edit tags: Breakfast is ticked, Sweet a dash,
  // Grain empty
  await editTags.click()
  const tags = page.getByRole('dialog', { name: 'Edit tags' })
  const box = (name: string) => page.getByRole('checkbox', { name })
  await expect(box('Breakfast')).toHaveAttribute('aria-checked', 'true')
  await expect(box('Sweet')).toHaveAttribute('aria-checked', 'mixed')
  await expect(box('Grain')).toHaveAttribute('aria-checked', 'false')

  // When the user ticks Grain and presses Cancel, the pick is dropped
  await box('Grain').click()
  await tags.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(tags).toHaveCount(0)
  await expect(editTags).toHaveAccessibleDescription('No changes')
  await expect(editTags).toBeFocused()

  // When the user ticks Grain, empties Breakfast and presses Done
  await editTags.click()
  await box('Grain').click()
  await box('Breakfast').click()
  await expect(box('Breakfast')).toHaveAttribute('aria-checked', 'false')
  await tags.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(tags).toHaveCount(0)
  await expect(editTags).toHaveAccessibleDescription(
    'Add: Grain Remove: Breakfast',
  )
  await expect(editTags).toBeFocused()

  // When the user opens Edit vendors: Costco a dash, Market empty; ticks
  // Market and presses Done
  await editVendors.click()
  const vendors = page.getByRole('dialog', { name: 'Edit vendors' })
  await expect(box('Costco')).toHaveAttribute('aria-checked', 'mixed')
  await expect(box('Market')).toHaveAttribute('aria-checked', 'false')
  await box('Market').click()
  await vendors.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(vendors).toHaveCount(0)
  await expect(editVendors).toHaveAccessibleDescription('Add: Market')
  await pantry.submitBulkEdit()

  // Then the confirm lists the three changes for every location
  const confirm = pantry.getBulkConfirmDialog()
  await expect(confirm).toContainText('Changes for every location')
  await expect(confirm).toContainText('Add tags')
  await expect(confirm).toContainText('Remove tags')
  await expect(confirm).toContainText('Add vendors')
  await expect(confirm).not.toContainText('Remove vendors')
  await pantry.applyBulkEdit()

  // Then each picked item has Grain and Market and not Breakfast; Sweet
  // and Costco stay as each item had them; Tea is unchanged
  const links = async (itemId: string) => {
    let row: { tagIds: string[]; vendorIds: string[] } | undefined
    if (baseURL === CLOUD_WEB_URL) {
      const { item } = await makeGql(request)<{
        item: { tagIds: string[]; vendorIds: string[] } | null
      }>('query ($id: ID!) { item(id: $id) { tagIds vendorIds } }', {
        id: itemId,
      })
      row = item ?? undefined
    } else {
      const found = (await readRows(page, 'items')).find((r) => r.id === itemId)
      row = found
        ? {
            tagIds: (found.tagIds as string[] | undefined) ?? [],
            vendorIds: (found.vendorIds as string[] | undefined) ?? [],
          }
        : undefined
    }
    return row
      ? { tagIds: [...row.tagIds].sort(), vendorIds: [...row.vendorIds].sort() }
      : undefined
  }
  await expect
    .poll(() => links(RICE))
    .toEqual({ tagIds: [GRAIN], vendorIds: [MARKET] })
  expect(await links(JAM)).toEqual({
    tagIds: [GRAIN, SWEET].sort(),
    vendorIds: [COSTCO, MARKET].sort(),
  })
  expect(await links(TEA)).toEqual({ tagIds: [SWEET], vendorIds: [] })
})
