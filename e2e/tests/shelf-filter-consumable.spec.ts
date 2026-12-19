import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import type { Fixture, FixtureFilterConfig } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import { expectSaveDone } from '../helpers/saveDone'
import { readStockAt } from '../helpers/stockReadback'
import { newUserContext } from '../helpers/userContext'
import { AddItemDialog } from '../pages/AddItemDialog'
import { PantryPage } from '../pages/PantryPage'
import { makeGql } from '../utils/cloud'

// The Consumable rule on filter shelves, from the web (shelf consumable PR B,
// task B.7 of docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md).
//
// RUNS IN BOTH PROJECTS (`local` and `cloud`). The fixture is plain data
// (helpers/fixture.ts). In cloud, the "Add to shelf" tests are the first
// real-SQL runs of `applyShelfFilterPicks(consumable, stockConversions)`
// started from the UI. Not in the Neon list (e2e/neonSpecs.ts): one write at
// a time, no lock race, no socket.
//
// What the tests can tell apart:
// - Every write is read back from the BACKEND (IndexedDB in local, GraphQL in
//   cloud) with `expect.poll`. The dialog shows a pick before any write, so a
//   screen alone proves nothing.
// - Mug has DIFFERENT numbers at My Home and at Office, and Office is not the
//   active location. Code that converted only the active row would leave
//   Office's 0.25 opened and its 1.5 target.
// - The shelf page shows Cups (not consumable) BEFORE the test checks that
//   Milk (consumable) is absent, so the absence is not an empty first paint.

const HOME = 'HOME'
const OFFICE = 'OFFICE'
const MILK = 'aaaaaaaa-5c0f-0000-0000-000000000001'
const MUG = 'aaaaaaaa-5c0f-0000-0000-000000000002'
const CUPS = 'aaaaaaaa-5c0f-0000-0000-000000000003'
const FLOUR = 'aaaaaaaa-5c0f-0000-0000-000000000004'
const BREAKFAST = 'aaaaaaaa-5c0f-0000-0000-0000000000r1'
const SHELF = 'shelf-consumable-rule'

/** A household manager who is only a viewer at Office, cloud test 2c. */
const MANAGER = `${E2E_SECOND_USER_ID}-shelf-consumable-manager`

/** The fixture, with one filter shelf whose rule the test chooses. */
function fixtureWith(filterConfig: FixtureFilterConfig): Fixture {
  return {
    locations: [
      // Keep the default location first (e2e/CLAUDE.md, "Location order is
      // assigned differently in the two modes").
      { key: HOME, name: 'My Home', isDefault: true },
      { key: OFFICE, name: 'Office' },
    ],
    vendors: [],
    items: [
      { id: MILK, name: 'Milk' },
      { id: MUG, name: 'Mug' },
      { id: CUPS, name: 'Cups', consumable: false },
      {
        id: FLOUR,
        name: 'Flour',
        targetUnit: 'measurement',
        measurementUnit: 'g',
        amountPerPackage: 1000,
      },
    ],
    stocks: [
      { itemId: MILK, location: HOME },
      // Two rows with different numbers: "convert each row" differs from
      // "convert the active row only"
      {
        itemId: MUG,
        location: HOME,
        packedQuantity: 2,
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 0.5,
      },
      {
        itemId: MUG,
        location: OFFICE,
        packedQuantity: 1,
        unpackedQuantity: 0.25,
        targetQuantity: 1.5,
        refillThreshold: 0,
      },
      { itemId: CUPS, location: HOME },
      {
        itemId: FLOUR,
        location: HOME,
        packedQuantity: 1,
        targetQuantity: 2000,
        refillThreshold: 500,
      },
    ],
    shelves: [
      {
        id: SHELF,
        name: 'Test Shelf',
        type: 'filter',
        order: 0,
        itemIds: [],
        filterConfig,
      },
    ],
    recipes: [
      {
        id: BREAKFAST,
        name: 'Breakfast',
        items: [
          { itemId: MILK, defaultAmount: 1 },
          { itemId: MUG, defaultAmount: 1 },
        ],
      },
    ],
  }
}

const NOT_CONSUMABLE: FixtureFilterConfig = { consumable: 'notConsumable' }

async function seedFixture(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  filterConfig: FixtureFilterConfig,
): Promise<Record<string, string>> {
  const fixture = fixtureWith(filterConfig)
  const ids =
    baseURL === CLOUD_WEB_URL
      ? await seedCloudFixture(request, fixture)
      : await seedLocalFixture(page, fixture)
  // A precondition, not a behaviour check: the rule really reached the
  // backend. A seed that dropped it would fail later as a missing button.
  const seeded = await readShelf(page, request, baseURL, SHELF)
  expect(seeded?.consumable ?? null).toBe(filterConfig.consumable ?? null)
  return ids
}

// ─── Backend readbacks ──────────────────────────────────────────────────────
//
// A cloud run has no IndexedDB, so each helper reads IndexedDB in local and
// runs a GraphQL query in cloud.

type ShelfRule = {
  name: string
  recipeIds: string[]
  consumable: string | null
}

/** The shelf's recipe ids and rule. `id` or, with `byName`, the name. */
async function readShelf(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  id: string,
  byName?: string,
): Promise<ShelfRule | undefined> {
  type Row = {
    id: string
    name: string
    filterConfig?: {
      recipeIds?: string[] | null
      consumable?: string | null
    } | null
  }
  let rows: Row[]
  if (baseURL === CLOUD_WEB_URL) {
    const { shelves } = await makeGql(request)<{ shelves: Row[] }>(
      'query { shelves { id name filterConfig { recipeIds consumable } } }',
    )
    rows = shelves
  } else {
    rows = (await readRows(page, 'shelves')) as unknown as Row[]
  }
  const row = rows.find((r) => (byName ? r.name === byName : r.id === id))
  if (!row) return undefined
  return {
    name: row.name,
    recipeIds: row.filterConfig?.recipeIds ?? [],
    consumable: row.filterConfig?.consumable ?? null,
  }
}

/** Is the item consumable? `undefined` when there is no such item. */
async function readConsumable(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  match: { id?: string; name?: string },
): Promise<boolean | undefined> {
  type Row = { id: string; name: string; consumable?: boolean }
  let rows: Row[]
  if (baseURL === CLOUD_WEB_URL) {
    const { items } = await makeGql(request)<{ items: Row[] }>(
      'query { items { id name consumable } }',
    )
    rows = items
  } else {
    rows = (await readRows(page, 'items')) as unknown as Row[]
  }
  const row = rows.find((r) =>
    match.id ? r.id === match.id : r.name === match.name,
  )
  // A seeded local row may have no `consumable` key: consumable (the
  // product default)
  return row ? row.consumable !== false : undefined
}

/** The item ids of a recipe, sorted. */
async function readRecipeItemIds(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  recipeId: string,
): Promise<string[]> {
  if (baseURL === CLOUD_WEB_URL) {
    const { recipe } = await makeGql(request)<{
      recipe: { items: { itemId: string }[] } | null
    }>('query ($id: ID!) { recipe(id: $id) { items { itemId } } }', {
      id: recipeId,
    })
    return (recipe?.items ?? []).map((ri) => ri.itemId).sort()
  }
  const rows = (await readRows(page, 'recipes')) as unknown as {
    id: string
    items: { itemId: string }[]
  }[]
  return (rows.find((r) => r.id === recipeId)?.items ?? [])
    .map((ri) => ri.itemId)
    .sort()
}

/** The four numbers of one stock row, for a `toEqual`. */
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

// ─── Page helpers ───────────────────────────────────────────────────────────

/** Search `query` on the test shelf, then open the picks dialog of `name`. */
async function openPicksDialog(page: Page, query: string, name: string) {
  const pantry = new PantryPage(page)
  await pantry.gotoWithSearch({ groupBy: 'shelf', id: SHELF, q: query })
  await pantry.getTailActionButton('Add to shelf', name).click()
  const dialog = page.getByRole('dialog')
  await expect(
    dialog.getByRole('heading', { name: `Add ${name} to Test Shelf` }),
  ).toBeVisible()
  return dialog
}

/**
 * The top bar Save of the Filters tab (`TopBarSaveButton`, portalled into
 * the shelf layout, routes/settings/household/shelves/$shelfId.tsx). Since
 * 2026-12-19 the tab saves only on Save (design
 * docs/features/shelf/2026-12-19-shelf-filters-save-design.md).
 */
function filtersSave(page: Page) {
  return page.getByRole('button', { name: 'Save', exact: true })
}

/** The test shelf's Filters tab in settings. */
async function gotoFilters(page: Page) {
  await page.goto(`/settings/household/shelves/${SHELF}/filters`)
  await expect(
    page.getByRole('radiogroup', { name: 'Consumable' }),
  ).toBeVisible()
}

const contexts: BrowserContext[] = []

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    // The only cleanup of each test (E2E speed plan, decision D7). The
    // manager is listed for test 2c; for the other tests it has no rows.
    await cleanupCloudData(request, [MANAGER, E2E_USER_ID])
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

test('user can make a recipe shelf Not consumable on the Filters tab', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a filter shelf that filters by the Breakfast recipe
  await seedFixture(page, request, baseURL, { recipeIds: [BREAKFAST] })

  // When the user chooses Not consumable on its Filters tab
  await gotoFilters(page)
  await page.getByRole('radio', { name: /^Not consumable/ }).click()

  // Then the question asks first, with Cancel focused
  const question = page.getByRole('alertdialog')
  await expect(
    question.getByRole('heading', { name: 'Remove the recipe filters?' }),
  ).toBeVisible()
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused()

  // When the user confirms and presses Save
  await question.getByRole('button', { name: 'Remove and continue' }).click()
  await expect(question).toHaveCount(0)
  await filtersSave(page).click()
  await expectSaveDone(page)

  // Then the stored rule is Not consumable, with no recipe filter
  await expect
    .poll(async () => await readShelf(page, request, baseURL, SHELF))
    .toEqual({ name: 'Test Shelf', recipeIds: [], consumable: 'notConsumable' })
  // And the Recipes badges are off, with the note
  await expect(
    page.getByText('Recipes hold consumable items only.'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /^Breakfast/ }),
  ).toHaveAttribute('aria-disabled', 'true')

  // And the shelf page shows Cups (not consumable) and not Milk. Cups first,
  // so the absence below is not an empty first paint.
  const pantry = new PantryPage(page)
  await page.goto(`/?groupBy=shelf&id=${SHELF}`)
  await expect(pantry.getItemCard('Cups')).toBeVisible()
  await expect(pantry.getItemCard('Milk')).toHaveCount(0)
})

// docs/features/shelf/2026-12-03-bug-filter-badges-keyboard.md: Tab did not
// reach a filter badge, and Enter and Space did nothing.
test('user can turn a recipe filter on and off with the keyboard only', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a filter shelf with no filters
  await seedFixture(page, request, baseURL, {})
  await gotoFilters(page)
  const badge = page.getByRole('button', { name: /^Breakfast/ })
  await expect(badge).toHaveAttribute('aria-pressed', 'false')

  // When the user presses Tab until the Breakfast badge has the focus. The
  // page starts with nothing focused, so the walk passes the navigation
  // first.
  let reached = false
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = await badge.evaluate((el) => el === document.activeElement)
  }
  expect(reached).toBe(true)

  // And presses Enter
  await page.keyboard.press('Enter')

  // Then the badge shows it is on, in the draft, and keeps the focus
  await expect(badge).toHaveAttribute('aria-pressed', 'true')
  await expect(badge).toBeFocused()

  // When the user presses Space, the badge is off again, and Space once
  // more turns it on
  await page.keyboard.press(' ')
  await expect(badge).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press(' ')
  await expect(badge).toHaveAttribute('aria-pressed', 'true')

  // When the user presses Save
  await filtersSave(page).click()

  // Then the recipe filter is stored, and the badge kept its state through
  // the save
  await expect
    .poll(async () => await readShelf(page, request, baseURL, SHELF))
    .toEqual({ name: 'Test Shelf', recipeIds: [BREAKFAST], consumable: null })
  await expect(badge).toHaveAttribute('aria-pressed', 'true')
  await expect(filtersSave(page)).toBeDisabled()
})

test('user can add a consumable item to a Not consumable shelf, and each location is converted', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a Not consumable shelf, and Mug (consumable, in Breakfast) with
  // different opened stock at My Home and at Office
  const ids = await seedFixture(page, request, baseURL, NOT_CONSUMABLE)
  const home = ids[HOME] as string
  const office = ids[OFFICE] as string

  // When the user searches Mug on the shelf and presses Add to shelf
  const dialog = await openPicksDialog(page, 'mug', 'Mug')

  // Then the dialog marks it not consumable, says it leaves 1 recipe, and
  // shows both locations, My Home first
  await expect(
    dialog.getByRole('radio', { name: 'Mark as not consumable' }),
  ).toBeChecked()
  await expect(dialog).toContainText(
    'It will be removed from 1 recipe, because only consumable items can be in a recipe.',
  )
  const rows = dialog.getByRole('row')
  await expect(rows.nth(1)).toContainText('My Home')
  await expect(rows.nth(1)).toContainText('0.5 → 0')
  await expect(rows.nth(2)).toContainText('Office')
  await expect(rows.nth(2)).toContainText('0.25 → 0')
  // Target and Refill are fields holding the suggested whole numbers
  // (`toNonConsumableQuantities`: opened to 0, target and refill rounded up)
  const field = (name: string) => dialog.getByRole('spinbutton', { name })
  await expect(field('New target quantity at My Home')).toHaveValue('3')
  await expect(field('New refill threshold at My Home')).toHaveValue('1')
  await expect(field('New target quantity at Office')).toHaveValue('2')
  await expect(field('New refill threshold at Office')).toHaveValue('0')

  // When the user presses Add
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Then Mug is not consumable and left Breakfast
  await expect
    .poll(() => readConsumable(page, request, baseURL, { id: MUG }))
    .toBe(false)
  expect(await readRecipeItemIds(page, request, baseURL, BREAKFAST)).toEqual([
    MILK,
  ])
  // And each location has its own new numbers; Office is not the active
  // location, so a write of the active row only fails here
  await expect
    .poll(() => stockNumbers(page, request, baseURL, MUG, office))
    .toEqual({
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 0,
    })
  expect(await stockNumbers(page, request, baseURL, MUG, home)).toEqual({
    packedQuantity: 2,
    unpackedQuantity: 0,
    targetQuantity: 3,
    refillThreshold: 1,
  })
  // And Mug shows on the shelf
  await expect(new PantryPage(page).getItemCard('Mug')).toBeVisible()
})

test('user can change a location target in the add to shelf dialog', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a Not consumable shelf and Mug at two locations
  const ids = await seedFixture(page, request, baseURL, NOT_CONSUMABLE)
  const office = ids[OFFICE] as string

  // When the user types 4 as Office's new target and presses Add
  const dialog = await openPicksDialog(page, 'mug', 'Mug')
  const officeTarget = dialog.getByRole('spinbutton', {
    name: 'New target quantity at Office',
  })
  await expect(officeTarget).toHaveValue('2')
  await officeTarget.fill('4')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Then Office's target is the typed 4, not the suggested 2
  await expect
    .poll(
      async () =>
        (await stockNumbers(page, request, baseURL, MUG, office))
          ?.targetQuantity,
    )
    .toBe(4)
})

test('location viewer sees that location read only in the add to shelf dialog, and Add is off', async ({
  browser,
  request,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'cloud mode only')
  test.setTimeout(60000)
  // Given the owner's household with a Not consumable shelf, and a household
  // manager who takes part at My Home and is only a viewer at Office. The
  // manager is added BEFORE their first request (the 409 rule of
  // `addHouseholdMember`).
  const fixture = fixtureWith(NOT_CONSUMABLE)
  const ids = await seedCloudFixture(request, fixture)
  const home = ids[HOME] as string
  const office = ids[OFFICE] as string
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: MANAGER,
    householdRole: 'manager',
    locations: [
      { locationId: home, role: 'participant' },
      { locationId: office, role: 'viewer' },
    ],
  })
  const context = await newUserContext(browser, MANAGER, [
    { name: 'active-location-id:cloud', value: home },
  ])
  contexts.push(context)
  const page = await context.newPage()

  // When the manager opens the dialog for Mug
  const dialog = await openPicksDialog(page, 'mug', 'Mug')

  // Then Office's row is text with the reason, My Home's row has fields, and
  // Add is off
  const officeRow = dialog.getByRole('row').filter({ hasText: 'Office' })
  await expect(officeRow).toContainText(
    'You can view Office, but not change it.',
  )
  await expect(officeRow).toContainText('1.5 → 2')
  await expect(
    dialog.getByRole('spinbutton', { name: 'New target quantity at My Home' }),
  ).toHaveValue('3')
  await expect(
    dialog.getByRole('spinbutton', { name: 'New target quantity at Office' }),
  ).toHaveCount(0)
  await expect(
    dialog.getByRole('button', { name: 'Add', exact: true }),
  ).toBeDisabled()

  // And nothing was written: Mug is still consumable, My Home still holds
  // 0.5 opened (read as the owner)
  expect(await readConsumable(page, request, baseURL, { id: MUG })).toBe(true)
  expect(
    (await stockNumbers(page, request, baseURL, MUG, home))?.unpackedQuantity,
  ).toBe(0.5)
})

test('user can add a non-consumable item to a Consumable recipe shelf', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a Consumable shelf that filters by Breakfast, and Cups (not
  // consumable, in no recipe)
  await seedFixture(page, request, baseURL, {
    consumable: 'consumable',
    recipeIds: [BREAKFAST],
  })

  // When the user searches Cups on the shelf: the row offers Add to shelf,
  // not the "not consumable" note (decision C16)
  const dialog = await openPicksDialog(page, 'cups', 'Cups')

  // Then the dialog marks it consumable AND picks Breakfast
  await expect(
    dialog.getByRole('radio', { name: 'Mark as consumable' }),
  ).toBeChecked()
  await expect(dialog.getByRole('radio', { name: 'Breakfast' })).toBeChecked()

  // When the user presses Add
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Then Cups is consumable and in Breakfast. In cloud the flag is written
  // BEFORE the recipe check (decision C10), or the server refuses the pick.
  await expect
    .poll(() => readRecipeItemIds(page, request, baseURL, BREAKFAST))
    .toEqual([MILK, MUG, CUPS].sort())
  expect(await readConsumable(page, request, baseURL, { id: CUPS })).toBe(true)
  await expect(new PantryPage(page).getItemCard('Cups')).toBeVisible()
})

test('user sees the Info tab note for an item tracked in a measurement unit on a Not consumable shelf', async ({
  page,
  request,
  baseURL,
}) => {
  // Given a Not consumable shelf, and Flour (consumable, tracked in grams)
  await seedFixture(page, request, baseURL, NOT_CONSUMABLE)

  // When the user searches Flour on the shelf
  const pantry = new PantryPage(page)
  await pantry.gotoWithSearch({ groupBy: 'shelf', id: SHELF, q: 'flour' })

  // Then the row shows the note (a present thing first), and no button
  await expect(
    page.getByText(
      "This item is tracked in a measurement unit. To make it not consumable, use the item's Info tab.",
    ),
  ).toBeVisible()
  await expect(pantry.getTailActionButton('Add to shelf', 'Flour')).toHaveCount(
    0,
  )
})

test('user can create an item from the search on a Not consumable shelf', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a Not consumable shelf
  await seedFixture(page, request, baseURL, NOT_CONSUMABLE)

  // When the user searches "Plates", which no item has, and creates it
  const pantry = new PantryPage(page)
  await pantry.gotoWithSearch({ groupBy: 'shelf', id: SHELF, q: 'Plates' })
  await pantry.getCreateItemButton().click()
  // Add Item opens with the name, and Consumable fixed off (search Create
  // design, D6)
  const addItem = new AddItemDialog(page)
  const consumable = addItem
    .getDialog()
    .getByRole('switch', { name: 'Consumable' })
  await expect(consumable).not.toBeChecked()
  await expect(consumable).toBeDisabled()
  await addItem.createTypedName('Plates')

  // Then the stored item is not consumable (decision C14)
  await expect
    .poll(() => readConsumable(page, request, baseURL, { name: 'Plates' }))
    .toBe(false)
  // And it shows on the shelf at once
  await expect(pantry.getItemCard('Plates')).toBeVisible()
})

test('user returns to the Consumable menu after answering the recipe question in the create shelf dialog', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given the Breakfast recipe
  await seedFixture(page, request, baseURL, NOT_CONSUMABLE)

  // When the user starts a filter shelf with the Breakfast recipe filter
  await page.goto('/settings/household/shelves')
  await page.getByRole('button', { name: 'Add shelf' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Kept Things')
  await dialog.getByRole('button', { name: 'Recipes' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Breakfast' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  // And chooses Not consumable, then "Remove and continue"
  await dialog.getByRole('button', { name: 'Consumable' }).click()
  await page.getByRole('menuitemradio', { name: 'Not consumable' }).click()
  const question = page.getByRole('alertdialog')
  await question.getByRole('button', { name: 'Remove and continue' }).click()
  await expect(question).toHaveCount(0)

  // Then focus is back on the Consumable menu button, which now shows the
  // choice. The menu item that opened the question is gone, so without a
  // target the focus would land on the page body.
  await expect(
    dialog.getByRole('button', { name: 'Not consumable' }),
  ).toBeFocused()
  // And the Recipes menu button is off
  await expect(dialog.getByRole('button', { name: 'Recipes' })).toBeDisabled()

  // When the user creates the shelf
  await dialog.getByRole('button', { name: 'Create Shelf' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Then the stored shelf has the rule and no recipe filter
  await expect
    .poll(() => readShelf(page, request, baseURL, '', 'Kept Things'))
    .toEqual({
      name: 'Kept Things',
      recipeIds: [],
      consumable: 'notConsumable',
    })
})

// ─── Axe scans, light and dark ──────────────────────────────────────────────
// `a11y.spec.ts` does not run in `cloud`, so these are the cloud scans.

async function scanEverything(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  await seedFixture(page, request, baseURL, { recipeIds: [BREAKFAST] })

  // 1. The question on the Filters tab
  await gotoFilters(page)
  await injectAxe(page)
  await page.getByRole('radio', { name: /^Not consumable/ }).click()
  const question = page.getByRole('alertdialog')
  await expect(
    question.getByRole('button', { name: 'Remove and continue' }),
  ).toBeVisible()
  await checkDialogA11y(page, '[role="alertdialog"]')

  // 2. The Filters tab with Not consumable and the Recipes badges off
  await question.getByRole('button', { name: 'Remove and continue' }).click()
  await expect(question).toHaveCount(0)
  await expect(
    page.getByText('Recipes hold consumable items only.'),
  ).toBeVisible()
  await checkA11y(page, undefined, AXE_OPTIONS)
  // Save the draft, so the shelf is Not consumable for step 4
  await filtersSave(page).click()
  await expectSaveDone(page)

  // 3. The create shelf dialog with the Consumable menu open
  await page.goto('/settings/household/shelves')
  await injectAxe(page)
  await page.getByRole('button', { name: 'Add shelf' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Consumable' }).click()
  await expect(
    page.getByRole('menuitemradio', { name: 'Not consumable' }),
  ).toBeVisible()
  await checkDialogA11y(page, '[role="dialog"]')
  await checkDialogA11y(page, '[role="menu"]')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 4. The picks dialog with the summary and the location table. The shelf
  // is Not consumable since step 2.
  const picks = await openPicksDialog(page, 'mug', 'Mug')
  await expect(
    picks.getByRole('spinbutton', { name: 'New target quantity at Office' }),
  ).toHaveValue('2')
  await injectAxe(page)
  await checkDialogA11y(page, '[role="dialog"]')
}

test('user can use the shelf Consumable rule without accessibility violations', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(90000)
  await scanEverything(page, request, baseURL)
})

test.describe('dark mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('theme-preference', 'dark')
    })
  })

  test('user can use the shelf Consumable rule in dark mode without accessibility violations', async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(90000)
    await scanEverything(page, request, baseURL)
  })
})
