import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_USER_ID, homeLocationName } from '../../constants'
import { AXE_OPTIONS } from '../../helpers/axe'
import { seedCloudFixture } from '../../helpers/cloudSeed'
import { cleanupCloudData } from '../../helpers/cloudTeardown'
import type { Fixture } from '../../helpers/fixture'
import { seedLocalFixture } from '../../helpers/localSeed'
import { expectSaveDone } from '../../helpers/saveDone'
import { readStockAt } from '../../helpers/stockReadback'
import { LocationItemsPage } from '../../pages/settings/LocationItemsPage'
import { LocationsPage } from '../../pages/settings/LocationsPage'
import { makeGql } from '../../utils/cloud'

// Runs in BOTH projects, local and cloud.
//
// Every test here is UI-driven: it opens /settings/household/locations and clicks "Add
// location". Nothing in this file seeds a database. The only `page.evaluate()`
// call is the local-mode teardown below.
//
// An earlier version of this comment said the fixtures seed IndexedDB and that
// the file is therefore local-only. That was false — the file never seeded
// anything.
//
// Cloud isolation is by row ownership, not by database: `/e2e/cleanup` deletes
// the household E2E_USER_ID owns, its locations included. The next request
// then runs first sign-in, which makes a new household with one location,
// "Home". Without that cleanup run 2 would see run 1's "Office" and fail.
//
// THE STARTING LOCATION HAS A DIFFERENT NAME IN EACH MODE: "My Home" in local
// (Dexie's `on('populate')`), "Home" in cloud (first sign-in,
// `firstLocationName` in apps/server/src/lib/household.ts). `homeLocationName`
// in e2e/constants.ts picks the right one. They also follow different delete
// rules: local's "My Home" is the default and cannot be deleted; cloud has no
// default location, and since households H5 task F.7 any location may go,
// the last one too (before, the server refused it with `LAST_LOCATION`). The
// two delete tests at the end of this file cover one mode each.
//
// Name lookups are scoped to <main>: /settings/household/locations is not a fullscreen
// page, so at Playwright's default (desktop) viewport the sidebar's
// LocationSwitcher also renders the active location's name.

test.beforeEach(async ({ page, request, baseURL }) => {
  // Prevent empty-data redirect to /onboarding so tests can navigate freely.
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
    await cleanupCloudData(request)
  }
})

test.afterEach(async ({ page, baseURL }) => {
  // Cloud mode: nothing to clean here. Each test cleans up in its own
  // beforeEach (E2E speed plan, decision D7).
  if (baseURL === CLOUD_WEB_URL) return
  // Local mode: clear IndexedDB, localStorage, and sessionStorage.
  await page.goto('/')
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    await Promise.all(
      dbs.map(({ name }) => {
        return new Promise<void>((resolve, reject) => {
          if (!name) {
            resolve()
            return
          }
          const req = indexedDB.deleteDatabase(name)
          req.onsuccess = () => resolve()
          req.onerror = () => reject(req.error)
          req.onblocked = () => {
            console.warn(
              `[afterEach] IndexedDB delete blocked for "${name}"...`,
            )
            resolve()
          }
        })
      }),
    )
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can create a location', async ({ page, baseURL }) => {
  // Given the locations settings page is open, showing the starting location
  await page.goto('/settings/household/locations')
  await expect(
    page
      .getByRole('main')
      .getByText(homeLocationName(baseURL), { exact: true }),
  ).toBeVisible()

  // When the user adds a location named "Office"
  // Add button aria-label: settings.locations.addLabel = "Add location" (src/routes/settings/household/locations/index.tsx)
  await page.getByRole('button', { name: 'Add location' }).click()
  // AddNameDialog input: label "Name" (src/components/shared/AddNameDialog/AddNameDialog.tsx)
  await page
    .getByRole('dialog')
    .getByLabel('Name', { exact: true })
    .fill('Office')
  // Submit: common.add = "Add"
  await page.getByRole('dialog').getByRole('button', { name: /^add$/i }).click()

  // Then "Office" appears in the list
  await expect(page.getByText('Office')).toBeVisible()
})

test('user can rename a location', async ({ page, baseURL }) => {
  await page.goto('/settings/household/locations')
  await expect(
    page
      .getByRole('main')
      .getByText(homeLocationName(baseURL), { exact: true }),
  ).toBeVisible()

  // Given a location "Office" exists
  await page.getByRole('button', { name: 'Add location' }).click()
  await page
    .getByRole('dialog')
    .getByLabel('Name', { exact: true })
    .fill('Office')
  await page.getByRole('dialog').getByRole('button', { name: /^add$/i }).click()
  await expect(page.getByText('Office')).toBeVisible()

  // When the user opens the page of Office and renames it to "Studio".
  // Since 2026-12-07 the name is edited on the location page, with Save in
  // its top bar (routes/settings/household/locations/$id.tsx). The name on
  // the list is a link, "Open {{name}}" (settings.locations.open).
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Open Office', exact: true })
    .click()
  await page.waitForURL('**/settings/household/locations/*')
  const main = page.getByRole('main')
  // The name field: LocationNameField, label common.nameLabel = "Name"
  const field = main.getByRole('textbox', { name: 'Name', exact: true })
  await expect(field).toHaveValue('Office')
  // Save: TopBarSaveButton, aria-label common.save = "Save". Off until a change
  const save = main.getByRole('button', { name: 'Save', exact: true })
  await expect(save).toBeDisabled()
  await field.fill('  Studio  ')
  await save.click()

  // Then the heading shows "Studio" and Save is off again
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Studio')
  await expect(save).toBeDisabled()

  // And on the list "Studio" is shown and "Office" is gone (a reload reads
  // the stored name, not the page's own state)
  await page.goto('/settings/household/locations')
  await expect(main.getByText('Studio', { exact: true })).toBeVisible()
  await expect(main.getByText('Office', { exact: true })).toHaveCount(0)
})

test('user sees no rename button on the locations list, and Sort by in the second row', async ({
  page,
  baseURL,
}) => {
  // Given the locations page, with the starting location
  await page.goto('/settings/household/locations')
  const main = page.getByRole('main')
  await expect(
    main.getByText(homeLocationName(baseURL), { exact: true }),
  ).toBeVisible()

  // Then the row has no rename button (since 2026-12-07)
  await expect(
    main.getByRole('link', {
      name: `Open ${homeLocationName(baseURL)}`,
      exact: true,
    }),
  ).toBeVisible()
  await expect(main.getByRole('button', { name: /^Rename/ })).toHaveCount(0)

  // And Sort by is in row 2, under the row that holds the title
  // (ListHeaderRows; the Toolbar carries data-toolbar-row)
  await expect(
    main.locator('[data-toolbar-row="row2"]').getByRole('combobox', {
      name: 'Sort by',
    }),
  ).toBeVisible()
  await expect(
    main
      .locator('[data-toolbar-row="row1"]')
      .getByRole('heading', { level: 1, name: 'Locations' }),
  ).toBeVisible()
  const title = await main
    .getByRole('heading', { level: 1, name: 'Locations' })
    .boundingBox()
  const sort = await main
    .getByRole('combobox', { name: 'Sort by' })
    .boundingBox()
  expect(title).not.toBeNull()
  expect(sort).not.toBeNull()
  if (title && sort) expect(sort.y).toBeGreaterThan(title.y + title.height)
})

// Issues #539 and #541 (2026-12-07). Sort by looks like the item lists' Sort
// by: on a phone only the current sort shows, the text "Sort by" from `lg` up.
// Every card is as tall as a card with a Delete button. In local mode the
// default "My Home" has no Delete, so its card was 25.5 px, not 40 px. In
// cloud every row of the owner has Delete, so the height check there is a
// negative control: it cannot fail.
test('user sees every location card at the same height, and Sort by without its text on a phone', async ({
  page,
  baseURL,
}) => {
  // Given a phone-width screen and a second location
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/settings/household/locations')
  const main = page.getByRole('main')
  await expect(
    main.getByText(homeLocationName(baseURL), { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Add location' }).click()
  await page
    .getByRole('dialog')
    .getByLabel('Name', { exact: true })
    .fill('Office')
  await page.getByRole('dialog').getByRole('button', { name: /^add$/i }).click()
  await expect(main.getByText('Office', { exact: true })).toBeVisible()

  // Then every card has the same height
  const heights = await main
    .locator('li')
    .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().height))
  expect(heights).toHaveLength(2)
  expect(heights[1]).toBeGreaterThan(30)
  expect(new Set(heights).size).toBe(1)

  // And Sort by shows the current sort, but not the text "Sort by"
  await expect(main.getByRole('combobox', { name: 'Sort by' })).toHaveText(
    'Custom',
  )
  await expect(main.getByText('Sort by', { exact: true })).toBeHidden()

  // When the screen is desktop width
  await page.setViewportSize({ width: 1280, height: 800 })

  // Then the text "Sort by" shows next to the control
  await expect(main.getByText('Sort by', { exact: true })).toBeVisible()
})

test('user can delete a non-default location', async ({ page, baseURL }) => {
  await page.goto('/settings/household/locations')
  await expect(
    page
      .getByRole('main')
      .getByText(homeLocationName(baseURL), { exact: true }),
  ).toBeVisible()

  // Given a location "Office" exists
  await page.getByRole('button', { name: 'Add location' }).click()
  await page
    .getByRole('dialog')
    .getByLabel('Name', { exact: true })
    .fill('Office')
  await page.getByRole('dialog').getByRole('button', { name: /^add$/i }).click()
  await expect(page.getByText('Office')).toBeVisible()

  // When the user opens Office and deletes it from its Info tab (owner review
  // round 4 of #729: the list rows have no Delete)
  await new LocationsPage(page).deleteFromPage('Office')

  // Then the Locations list shows, and "Office" is gone
  await expect(page).toHaveURL(/\/settings\/household\/locations\/?$/)
  await expect(
    page.getByRole('main').getByText(homeLocationName(baseURL), {
      exact: true,
    }),
  ).toBeVisible()
  await expect(page.getByText('Office')).not.toBeVisible()
})

test('the default location cannot be deleted', async ({ page, baseURL }) => {
  // LOCAL ONLY. Cloud has no default location; its rule is the test below.
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'cloud has no default location; see the last-location test',
  )

  // Given the locations page with only the default location
  await page.goto('/settings/household/locations')
  await expect(page.getByRole('main').getByText('My Home')).toBeVisible()

  // When the user opens its page
  await page.getByRole('link', { name: 'Open My Home' }).click()
  await expect(
    page.getByRole('main').getByRole('textbox', { name: 'Name', exact: true }),
  ).toHaveValue('My Home')

  // Then there is no delete control for the default location
  await expect(
    page.getByRole('button', { name: 'Delete My Home' }),
  ).toHaveCount(0)
})

test('user can delete the last location and sees the empty pantry', async ({
  page,
  baseURL,
}) => {
  // CLOUD ONLY. Local keeps a default location that is never deletable; see
  // the test above. Households H5 task F.7 (owner answer O8): until then the
  // server refused this delete with LAST_LOCATION.
  test.skip(
    baseURL !== CLOUD_WEB_URL,
    'local has a default location; see the test above',
  )
  const main = page.getByRole('main')

  // Given the household has one location, "Home" (made by first sign-in)
  await page.goto('/settings/household/locations')
  await expect(main.getByText('Home', { exact: true })).toBeVisible()

  // When the user deletes it from its page and confirms
  await new LocationsPage(page).deleteFromPage('Home')

  // Then the list is empty. The empty-state text is asserted first, so a list
  // that has not rendered yet cannot satisfy the absence check. It is checked
  // before the reload too: a click resolves when it is dispatched, not when
  // the delete has landed, so a reload right after it could abort it.
  // t('settings.locations.emptyTitle')
  await expect(main.getByText('No locations yet')).toBeVisible()
  await expect(main.getByText('Home', { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(main.getByText('No locations yet')).toBeVisible()
  await expect(main.getByText('Home', { exact: true })).toHaveCount(0)

  // And the pantry shows the empty screen, not a spinner
  // t('noLocations.title') / t('noLocations.create')
  await page.goto('/')
  await expect(
    main.getByText('You have no locations in this household yet.'),
  ).toBeVisible()

  // When the user creates a location from there
  await main.getByRole('button', { name: 'Create a location' }).click()
  await page
    .getByRole('dialog')
    .getByLabel('Name', { exact: true })
    .fill('Office')
  await page.getByRole('dialog').getByRole('button', { name: /^add$/i }).click()

  // Then the pantry is back, on the new location
  await expect(
    page.getByRole('button', { name: /current: Office/ }).first(),
  ).toBeVisible()
  await expect(
    main.getByText('You have no locations in this household yet.'),
  ).toHaveCount(0)
})

test('user can reorder locations', async ({ page, baseURL }) => {
  await page.goto('/settings/household/locations')
  await expect(
    page
      .getByRole('main')
      .getByText(homeLocationName(baseURL), { exact: true }),
  ).toBeVisible()

  // Given two extra locations exist: "Office" then "Cabin"
  await page.getByRole('button', { name: 'Add location' }).click()
  await page
    .getByRole('dialog')
    .getByLabel('Name', { exact: true })
    .fill('Office')
  await page.getByRole('dialog').getByRole('button', { name: /^add$/i }).click()
  await expect(page.getByText('Office')).toBeVisible()

  await page.getByRole('button', { name: 'Add location' }).click()
  await page
    .getByRole('dialog')
    .getByLabel('Name', { exact: true })
    .fill('Cabin')
  await page.getByRole('dialog').getByRole('button', { name: /^add$/i }).click()
  await expect(page.getByText('Cabin')).toBeVisible()

  // Sanity: initial order is Office then Cabin (newest appended last)
  const initialNames = await page
    .locator('text=/^(Office|Cabin)$/')
    .allTextContents()
  expect(initialNames.indexOf('Office')).toBeLessThan(
    initialNames.indexOf('Cabin'),
  )

  // When the user drags "Cabin" above "Office" using the drag handle.
  // dnd-kit's PointerSensor has an 8px activation distance, so we move the
  // mouse in steps (down → small move to activate → move up → up).
  // Drag handle aria-label: settings.locations.dragToReorder = "Drag to reorder {{name}}"
  const cabinHandle = page.getByRole('button', {
    name: 'Drag to reorder Cabin',
  })
  const officeHandle = page.getByRole('button', {
    name: 'Drag to reorder Office',
  })
  const cabinBox = await cabinHandle.boundingBox()
  const officeBox = await officeHandle.boundingBox()
  if (!cabinBox || !officeBox) throw new Error('drag handles not found')

  await page.mouse.move(
    cabinBox.x + cabinBox.width / 2,
    cabinBox.y + cabinBox.height / 2,
  )
  await page.mouse.down()
  // Move past the 8px activation threshold first.
  await page.mouse.move(
    cabinBox.x + cabinBox.width / 2,
    cabinBox.y + cabinBox.height / 2 - 12,
    { steps: 5 },
  )
  // Then move above Office's row so Cabin sorts before it.
  await page.mouse.move(officeBox.x + officeBox.width / 2, officeBox.y - 4, {
    steps: 10,
  })
  await page.mouse.up()

  // Then the order is Cabin before Office, and it persists across reload.
  await expect
    .poll(async () => page.locator('text=/^(Office|Cabin)$/').allTextContents())
    .toEqual(['Cabin', 'Office'])

  await page.reload()
  await expect(page.getByText('Cabin')).toBeVisible()
  const names = await page.locator('text=/^(Office|Cabin)$/').allTextContents()
  expect(names.indexOf('Cabin')).toBeLessThan(names.indexOf('Office'))
})

// The empty locations screen (households H5 task F.7). `a11y.spec.ts` runs in
// `local` and `pwa` only, and there a location list is never empty (local
// mode keeps its default location). So its scans, light and dark, live here
// in cloud, with the same axe rules (`e2e/helpers/axe.ts`), the way task F.4
// put the View only scans in `location-switcher.spec.ts`.
test.describe('cloud: the empty locations screen is accessible', () => {
  test.beforeEach(async ({ request, baseURL }) => {
    test.skip(baseURL !== CLOUD_WEB_URL, 'an empty list exists in cloud only')
    // The household's only location, "Home", is deleted through GraphQL.
    // The first request runs first sign-in, which makes it.
    const gql = makeGql(request)
    const { locations } = await gql<{ locations: { id: string }[] }>(
      `query { locations { id } }`,
    )
    const home = locations[0]
    if (!home) throw new Error('no Home after first sign-in')
    await gql(`mutation ($id: ID!) { deleteLocation(id: $id) }`, {
      id: home.id,
    })
  })

  async function scanEmptyPantry(page: Page) {
    await page.goto('/')
    await expect(
      page
        .getByRole('main')
        .getByText('You have no locations in this household yet.'),
    ).toBeVisible()
    await page.waitForLoadState('networkidle')
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  }

  test('user can view the empty locations screen without accessibility violations', async ({
    page,
  }) => {
    await scanEmptyPantry(page)
  })

  test('user can view the empty locations screen without accessibility violations in dark mode', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('theme-preference', 'dark')
    })
    await scanEmptyPantry(page)
  })
})

// Local mode's Sort by (households H7b task M.5, owner decision O54-B): Name
// and Custom only, saved on the device in `localStorage['location-sort']`.
// The cloud sorts, with four choices saved per person, are tested in
// `location-sort.spec.ts`.
test('user can sort locations by name in local mode', async ({
  page,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'cloud sorts are tested in location-sort.spec.ts',
  )
  const locationsPage = new LocationsPage(page)

  // Given three more locations, added in the order Cellar, Attic, Dock. The
  // list is in that order, after the default "My Home", which is not the
  // order by name
  await locationsPage.navigateTo()
  await expect(
    locationsPage.main().getByText('My Home', { exact: true }),
  ).toBeVisible()
  for (const name of ['Cellar', 'Attic', 'Dock']) {
    await page.getByRole('button', { name: 'Add location' }).click()
    await page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .fill(name)
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^add$/i })
      .click()
    await expect(
      locationsPage.main().getByText(name, { exact: true }),
    ).toBeVisible()
  }
  const names = ['My Home', 'Cellar', 'Attic', 'Dock']
  await locationsPage.expectOrder(names)

  // When the user sorts by Name, which offers only two choices here
  await locationsPage.openSortSelect()
  await expect(locationsPage.sortOptions().getByRole('option')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await locationsPage.chooseSort('Name')

  // Then the list is by name, and it still is after a reload
  const byName = ['Attic', 'Cellar', 'Dock', 'My Home']
  await locationsPage.expectOrder(byName)
  await page.reload()
  await expect(locationsPage.sortSelect()).toHaveText('Name')
  await locationsPage.expectOrder(byName)

  // And the switcher on the pantry uses the same order (owner decision O53-A)
  await locationsPage.openPantry()
  expect(await locationsPage.switcherNames(names)).toEqual(byName)
})

// ── The location Items tab (location items tab plan, PR W2) ──
//
// Design: docs/features/locations/2026-12-18-location-items-tab-design.md.
// Milk and Bread are stocked only at My Home (the item at ANOTHER location),
// Rice only at the Office. The page under test is the Office.

const MILK = 'item-li-milk'
const BREAD = 'item-li-bread'
const RICE = 'item-li-rice'

const ITEMS_FIXTURE: Fixture = {
  locations: [
    { key: 'HOME', name: 'My Home', isDefault: true },
    { key: 'OFFICE', name: 'Office' },
  ],
  vendors: [],
  items: [
    { id: MILK, name: 'Milk' },
    { id: BREAD, name: 'Bread' },
    { id: RICE, name: 'Rice' },
  ],
  stocks: [
    { itemId: MILK, location: 'HOME' },
    { itemId: BREAD, location: 'HOME' },
    { itemId: RICE, location: 'OFFICE' },
  ],
  shelves: [],
  recipes: [],
}

async function seedItemsFixture(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string> {
  const ids =
    baseURL === CLOUD_WEB_URL
      ? await seedCloudFixture(request, ITEMS_FIXTURE)
      : await seedLocalFixture(page, ITEMS_FIXTURE)
  return ids.OFFICE as string
}

/** The owner gives themself `role` at one location (an owner may). */
async function setOwnRole(
  request: APIRequestContext,
  locationId: string,
  role: 'viewer' | 'participant',
) {
  await makeGql(request)(
    `mutation ($locationId: ID!, $userId: ID!, $role: LocationRole!) {
      setLocationRole(locationId: $locationId, userId: $userId, role: $role) {
        userId
      }
    }`,
    { locationId, userId: E2E_USER_ID, role },
  )
}

test.describe('location Items tab', () => {
  test('user can stock several items at a location with one Save', async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(60000)
    // Given Milk and Bread stocked only at My Home
    const office = await seedItemsFixture(page, request, baseURL)
    const tab = new LocationItemsPage(page)
    await tab.navigateTo(office)

    // When the user ticks both on the Office's Items tab
    await tab.tick('Milk').click()
    await tab.tick('Bread').click()
    // Then nothing is written yet
    expect(await readStockAt(page, request, baseURL, MILK, office)).toBe(
      undefined,
    )

    // When they press Save
    await tab.saveButton().click()
    await expectSaveDone(page)

    // Then both are stocked at the Office, at 0 on hand
    await expect
      .poll(
        async () =>
          (await readStockAt(page, request, baseURL, MILK, office))
            ?.packedQuantity,
      )
      .toBe(0)
    expect(
      await readStockAt(page, request, baseURL, BREAD, office),
    ).toBeTruthy()
    await expect(tab.tick('Milk')).toBeChecked()
  })

  test('user sees the confirm before an item with stock is removed', async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(60000)
    // Given Rice stocked at the Office with 3 on hand
    const office = await seedItemsFixture(page, request, baseURL)
    const tab = new LocationItemsPage(page)
    await tab.navigateTo(office)

    // When the user unticks Rice and presses Save
    await expect(tab.tick('Rice')).toBeChecked()
    await tab.tick('Rice').click()
    await tab.saveButton().click()

    // Then the confirm names Rice and its amount at the Office
    const confirm = tab.confirmDialog()
    await expect(confirm).toContainText('Remove 1 item from Office?')
    await expect(confirm).toContainText('on hand')
    expect(await readStockAt(page, request, baseURL, RICE, office)).toBeTruthy()

    // When they confirm
    await tab.confirmRemove().click()
    await expectSaveDone(page)

    // Then Rice is no longer stocked at the Office
    await expect
      .poll(async () => readStockAt(page, request, baseURL, RICE, office))
      .toBe(undefined)
  })

  test('user who leaves the Items tab with a draft is asked first', async ({
    page,
    request,
    baseURL,
  }) => {
    const office = await seedItemsFixture(page, request, baseURL)
    const tab = new LocationItemsPage(page)
    await tab.navigateTo(office)
    await tab.tick('Milk').click()

    await tab.tab('Info').click()

    await expect(tab.unsavedDialog()).toBeVisible()
  })

  test('location participant cannot untick a saved item', async ({
    page,
    request,
    baseURL,
  }) => {
    test.skip(baseURL !== CLOUD_WEB_URL, 'roles exist in cloud only')
    // Given the owner is only a participant at the Office
    const office = await seedItemsFixture(page, request, baseURL)
    await setOwnRole(request, office, 'participant')
    const tab = new LocationItemsPage(page)
    await tab.navigateTo(office)

    // Then the saved Rice tick is on and disabled, with the note
    await expect(tab.tick('Rice')).toBeChecked()
    await expect(tab.tick('Rice')).toBeDisabled()
    await expect(
      page.getByText('Only an organizer of Office can remove an item from it.'),
    ).toBeVisible()
    // And Milk can still be ticked
    await expect(tab.tick('Milk')).toBeEnabled()
  })

  test('location viewer sees the ticks disabled', async ({
    page,
    request,
    baseURL,
  }) => {
    test.skip(baseURL !== CLOUD_WEB_URL, 'roles exist in cloud only')
    const office = await seedItemsFixture(page, request, baseURL)
    await setOwnRole(request, office, 'viewer')
    const tab = new LocationItemsPage(page)
    await tab.navigateTo(office)

    await expect(tab.tick('Rice')).toBeChecked()
    await expect(tab.tick('Rice')).toBeDisabled()
    await expect(tab.tick('Milk')).toBeDisabled()
    await expect(
      page.getByText(
        'Only a participant or organizer of Office can change its items.',
      ),
    ).toBeVisible()
    await expect(tab.saveButton()).toHaveCount(0)
  })
})
