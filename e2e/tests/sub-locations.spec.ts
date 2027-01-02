import { expect, type Page, test } from '@playwright/test'
import { readRows, seedRows } from '../helpers/locationSeed'
import { expectSaveDone } from '../helpers/saveDone'
import { NotesPanel } from '../pages/NotesPanel'
import { PantryPage } from '../pages/PantryPage'
import { LocationsPage } from '../pages/settings/LocationsPage'

// ── WHAT THIS FILE COVERS (sub-locations plan PR W1a) ────────────────────────
//
// The location tree on the web, local mode:
//
// | # | Test | What must be true |
// |---|------|-------------------|
// | 1 | the sidebar switcher | sub-locations start folded; a fold row opens one level and keeps the menu open; a pick inside works |
// | 2 | Settings › Locations | the same tree; the open rows are remembered on the device, also after a reload |
// | 3 | the location page's title switcher | a search finds a row inside a folded branch and shows its path |
// | 4 | the switcher search (PR W1b) | a search shows a match with its parents, and a pick works |
// | 5 | Add location with a parent (PR W1b, owner review round 2 of #732) | the Add dialog's Parent location makes a child of House |
// | 6 | Parent location (PR W1b, owner review of #732) | the field and Save move Go bag, with Power, into Car |
// | 7 | "My Home" (PR W1b, N11) | its Parent location field is turned off, with the reason |
// | 8 | delete with sub-locations (PR W1b) | the default moves them up; "Delete them too" removes them |
// | 9 | the Pantry total view (PR W2) | House shows the total of House and Go bag, never Car; "House only" shows House's own; quick edit writes the picked place only |
// | 10 | Shopping on the total view (PR W2b) | House's cart lists a Go bag item; the checkout puts Water in House, never in Go bag |
// | 11 | Cooking on the total view (PR W2b) | the person leaves House out, so the cook takes from Go bag; never Car |
// | 12 | warnings (PR W3) | "Not checked" on Go bag gives Go bag's page a warning button whose panel lists Water; House gets the warning icon with its name (the bag's count, default choice), its notes button and compact switcher get the warning dot, and its notes panel lists Water "in Go bag"; Mark as checked on House's total view clears it and stores the check |
//
// ── THE FIXTURE ──────────────────────────────────────────────────────────────
//
// My Home (the seeded default), House › Go bag › Power, and Car › Trunk box.
// Two branches, and one of them three levels deep, so "opens every level at
// once" and "opens the wrong branch" each fail a test. The rows are written
// to IndexedDB after the first load (`seedRows`), so each test starts from
// the same tree.
//
// Local only. The cloud flows (a move between trees with the confirm, a
// bag's People) are in `sub-locations-cloud.spec.ts`.

const now = new Date().toISOString()

function row(id: string, name: string, order: number, parentId?: string) {
  return {
    id,
    name,
    order,
    isDefault: false,
    ...(parentId ? { parentId } : {}),
    createdAt: new Date(now),
    updatedAt: new Date(now),
  }
}

async function seedTree(page: Page) {
  await page.goto('/')
  await seedRows(page, 'locations', [
    row('house', 'House', 1),
    row('bag', 'Go bag', 2, 'house'),
    row('power', 'Power', 3, 'bag'),
    row('car', 'Car', 4),
    row('trunk', 'Trunk box', 5, 'car'),
  ])
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
})

test.afterEach(async ({ page }) => {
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

test('user can open a branch of the location switcher and pick a sub-location', async ({
  page,
}) => {
  // Given the tree, and the pantry with the sidebar switcher
  await seedTree(page)
  const locations = new LocationsPage(page)
  await locations.openPantry()

  // When the user opens the switcher
  await locations.switcher().click()
  const menu = page.getByRole('menu')

  // Then the top locations show, and their sub-locations are folded
  await expect(
    menu.getByRole('menuitem', { name: 'House', exact: true }),
  ).toBeVisible()
  await expect(
    menu.getByRole('menuitem', { name: 'Car', exact: true }),
  ).toBeVisible()
  await expect(
    menu.getByRole('menuitem', { name: 'Go bag', exact: true }),
  ).toHaveCount(0)
  const houseFold = menu.getByRole('menuitem', {
    name: 'Sub-locations of House',
    exact: true,
  })
  await expect(houseFold).toHaveAttribute('aria-expanded', 'false')

  // When the user opens House
  await houseFold.click()

  // Then the menu stays open with Go bag, one level only, and Car stays folded
  await expect(
    menu.getByRole('menuitem', { name: 'Go bag', exact: true }),
  ).toBeVisible()
  await expect(houseFold).toHaveAttribute('aria-expanded', 'true')
  await expect(
    menu.getByRole('menuitem', { name: 'Power', exact: true }),
  ).toHaveCount(0)
  await expect(
    menu.getByRole('menuitem', { name: 'Trunk box', exact: true }),
  ).toHaveCount(0)

  // When the user picks Go bag
  await menu.getByRole('menuitem', { name: 'Go bag', exact: true }).click()

  // Then Go bag is the active location
  await expect(locations.switcher()).toHaveText('Go bag')
})

test('user sees the location tree in Settings and the open rows are remembered', async ({
  page,
}) => {
  // Given the tree on Settings › Locations
  await seedTree(page)
  const locations = new LocationsPage(page)
  await locations.navigateTo()
  await locations.expectOrder(['My Home', 'House', 'Car'])

  // When the user opens House, then Go bag
  const main = locations.main()
  await main.getByRole('button', { name: 'Sub-locations of House' }).click()
  await main.getByRole('button', { name: 'Sub-locations of Go bag' }).click()

  // Then the branch shows in tree order, and Car's child stays folded
  await locations.expectOrder(['My Home', 'House', 'Go bag', 'Power', 'Car'])
  await expect(main.getByText('Trunk box', { exact: true })).toHaveCount(0)

  // When the page loads again
  await page.reload()

  // Then the same rows are open
  await locations.expectOrder(['My Home', 'House', 'Go bag', 'Power', 'Car'])
  await expect(
    main.getByRole('button', { name: 'Sub-locations of House' }),
  ).toHaveAttribute('aria-expanded', 'true')
})

test('user can find a folded sub-location by search in the location title switcher, with its path', async ({
  page,
}) => {
  // Given the My Home location page
  await seedTree(page)
  await page.goto('/settings/household/locations/local')
  const title = page
    .getByRole('heading', { level: 1 })
    .getByRole('button', { name: 'My Home', exact: true })
  await expect(title).toBeVisible()

  // When the user opens the title: Power is inside a folded branch
  await title.click()
  const list = page.getByRole('dialog')
  await expect(list.getByRole('option', { name: /^House/ })).toBeVisible()
  await expect(list.getByRole('option', { name: /^Power/ })).toHaveCount(0)

  // And types its name
  await list.getByRole('combobox').fill('pow')

  // Then Power shows, with the path of its parents
  const power = list.getByRole('option', { name: /^Power/ })
  await expect(power).toBeVisible()
  await expect(power).toContainText('House › Go bag')

  // And picking it opens its page
  await power.click()
  await expect(
    page
      .getByRole('heading', { level: 1 })
      .getByRole('button', { name: 'Power', exact: true }),
  ).toBeVisible()
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/\/power$/)
})

/** The location page of `id`, once its name field shows. */
async function openLocationPage(page: Page, id: string) {
  await page.goto(`/settings/household/locations/${id}`)
  await expect(
    page.getByRole('main').getByRole('textbox', { name: 'Name', exact: true }),
  ).toBeVisible()
}

test('user can search the location switcher and pick a match inside a folded branch', async ({
  page,
}) => {
  // Given the tree, and the pantry with the sidebar switcher
  await seedTree(page)
  const locations = new LocationsPage(page)
  await locations.openPantry()

  // When the user opens the switcher and types "pow"
  await locations.switcher().click()
  const menu = page.getByRole('menu')
  // The search box is a plain text input (SearchInput). It sits in the
  // popup dialog, beside the menu, not inside it (LocationSwitcher.tsx)
  await page
    .locator('[data-radix-menu-content]')
    .getByRole('textbox', { name: 'Search locations' })
    .fill('pow')

  // Then Power shows with its parents, and Car does not
  await expect(
    menu.getByRole('menuitem', { name: 'Power', exact: true }),
  ).toBeVisible()
  await expect(
    menu.getByRole('menuitem', { name: 'House', exact: true }),
  ).toBeVisible()
  await expect(
    menu.getByRole('menuitem', { name: 'Car', exact: true }),
  ).toHaveCount(0)

  // And picking Power makes it the active location
  await menu.getByRole('menuitem', { name: 'Power', exact: true }).click()
  await expect(locations.switcher()).toHaveText('Power')
})

test('user can add a location inside another one with Parent location', async ({
  page,
}) => {
  // Given Settings › Locations
  await seedTree(page)
  const locations = new LocationsPage(page)
  await locations.navigateTo()

  // When the user adds "Kitchen" with House as its parent
  await locations.addLocation('Kitchen', 'House')

  // Then the list shows Kitchen inside House
  await locations
    .main()
    .getByRole('button', { name: 'Sub-locations of House' })
    .click()
  await locations.expectOrder(['My Home', 'House', 'Go bag', 'Kitchen', 'Car'])
})

test('user can move a location into another tree with the parent field', async ({
  page,
}) => {
  // Given the Go bag page: Go bag is inside House and holds Power
  await seedTree(page)
  await openLocationPage(page, 'bag')
  const locations = new LocationsPage(page)
  await expect(locations.parentField()).toHaveText('House')

  // Power (inside Go bag) is in the list, but off
  await locations.parentField().click()
  await expect(page.getByRole('option', { name: /^Power/ })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  await page.keyboard.press('Escape')

  // When the user picks Car and presses Save
  await locations.pickParentAndSave('Car')

  // Then Go bag is inside Car, and Power moved with it
  await expectSaveDone(page)
  await expect(locations.parentField()).toHaveText('Car')
  await openLocationPage(page, 'power')
  await expect(locations.parentField()).toHaveText('Go bag')
  await openLocationPage(page, 'bag')
  await expect(locations.parentField()).toHaveText('Car')
})

test('user sees that "My Home" cannot move inside another location', async ({
  page,
}) => {
  await seedTree(page)
  await openLocationPage(page, 'local')
  await expect(new LocationsPage(page).parentField()).toBeDisabled()
  await expect(page.getByRole('main')).toContainText(
    'My Home always stays a top location.',
  )
})

test('user can delete a location and choose what happens to its sub-locations', async ({
  page,
}) => {
  await seedTree(page)

  // When the user deletes Go bag with the default choice
  await openLocationPage(page, 'bag')
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Delete Go bag', exact: true })
    .click()
  let confirm = page.getByRole('alertdialog')
  await expect(
    confirm.getByRole('button', { name: 'Move them up to House' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page).toHaveURL(/\/settings\/household\/locations$/)

  // Then Power is inside House now
  await openLocationPage(page, 'power')
  await expect(new LocationsPage(page).parentField()).toHaveText('House')

  // When the user deletes Car with "Delete them too"
  await openLocationPage(page, 'car')
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Delete Car', exact: true })
    .click()
  confirm = page.getByRole('alertdialog')
  await confirm.getByRole('button', { name: 'Delete them too' }).click()
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page).toHaveURL(/\/settings\/household\/locations$/)

  // Then Car and Trunk box are both gone
  const locations = new LocationsPage(page)
  await locations.expectOrder(['My Home', 'House'])
  await expect(
    locations.main().getByText('Trunk box', { exact: true }),
  ).toHaveCount(0)
  await expect(locations.main().getByText('Car', { exact: true })).toHaveCount(
    0,
  )
})

test('user sees the total of a location and its sub-locations in the Pantry, and edits one place', async ({
  page,
}) => {
  // Given Water at House (1 of 2), in Go bag (3 of 2) and in Car (5 of 2),
  // House is the active location, and the Pantry shows the list
  await seedTree(page)
  const item = {
    id: 'water',
    name: 'Water',
    tagIds: [],
    vendorIds: [],
    targetUnit: 'package',
    packageUnit: 'bottle',
    consumeAmount: 1,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  }
  const stock = (locationId: string, packedQuantity: number) => ({
    id: `water@${locationId}`,
    itemId: 'water',
    locationId,
    isActive: true,
    packedQuantity,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 1,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  })
  await seedRows(page, 'items', [item])
  await seedRows(page, 'itemStocks', [
    stock('house', 1),
    stock('bag', 3),
    stock('car', 5),
  ])
  await page.evaluate(() => {
    localStorage.setItem('active-location-id:local', 'house')
    localStorage.setItem('pantryViewPreference', 'list')
  })
  await page.goto('/')
  const main = page.getByRole('main')

  // Then Water shows the total of House and Go bag, never Car's 5
  await expect(
    main.getByRole('link', { name: /^Water 4 \/ 4 bottle/ }),
  ).toBeVisible()
  await expect(main.getByText('In House, Go bag')).toBeVisible()

  // When the user turns "Include sub-locations" off in the Sub-locations
  // menu (aria-label "Sub-locations", components/location/SubLocationViewMenu;
  // the menu stays open after the switch, so Escape closes it)
  await main.getByRole('button', { name: 'Sub-locations' }).click()
  const include = page.getByRole('menuitemcheckbox', {
    name: 'Include sub-locations',
  })
  await include.click()
  await expect(include).toHaveAttribute('aria-checked', 'false')
  await page.keyboard.press('Escape')

  // Then Water shows House's own stock
  await expect(
    main.getByRole('link', { name: /^Water 1 \/ 2 bottle/ }),
  ).toBeVisible()

  // When the user turns "Include sub-locations" back on, opens Water's
  // quick edit, picks Go bag and adds one
  await main.getByRole('button', { name: 'Sub-locations' }).click()
  await include.click()
  await expect(include).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await main.getByRole('button', { name: 'Update quantity of Water' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^Go bag/ }).click()
  await expect(
    dialog.getByRole('heading', { name: /^At Go bag/ }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Increase packed' }).click()
  await dialog.getByRole('button', { name: 'Update' }).click()
  await expect(dialog).toBeHidden()

  // Then only Go bag's row changed, and the line shows the new total
  await expect(
    main.getByRole('link', { name: /^Water 5 \/ 4 bottle/ }),
  ).toBeVisible()
  const rows = await readRows(page, 'itemStocks')
  const packed = (locationId: string) =>
    rows.find((r) => r.locationId === locationId)?.packedQuantity
  expect(packed('bag')).toBe(4)
  expect(packed('house')).toBe(1)
  expect(packed('car')).toBe(5)
})

// The Water rows of tests 10 and 11 (PR W2b): one per place
function waterAndBeans(fields: {
  house: [number, number]
  bag: [number, number]
  car: [number, number]
}) {
  const stockRow = (
    itemId: string,
    locationId: string,
    [packedQuantity, targetQuantity]: [number, number],
  ) => ({
    id: `${itemId}@${locationId}`,
    itemId,
    locationId,
    isActive: true,
    packedQuantity,
    unpackedQuantity: 0,
    targetQuantity,
    refillThreshold: 0,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  })
  return [
    stockRow('water', 'house', fields.house),
    stockRow('water', 'bag', fields.bag),
    stockRow('water', 'car', fields.car),
    stockRow('beans', 'bag', [1, 3]),
  ]
}

function shoppingItem(id: string, name: string) {
  return {
    id,
    name,
    tagIds: [],
    vendorIds: [],
    targetUnit: 'package',
    packageUnit: 'bottle',
    consumeAmount: 1,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  }
}

test('user can check out a cart on the total view, and the new stock goes to the location itself', async ({
  page,
}) => {
  // Given Water with a target at House and in Go bag, Canned beans only in
  // Go bag, and 2 Water in House's cart
  await seedTree(page)
  await seedRows(page, 'items', [
    shoppingItem('water', 'Water'),
    shoppingItem('beans', 'Canned beans'),
  ])
  await seedRows(
    page,
    'itemStocks',
    waterAndBeans({ house: [1, 2], bag: [3, 4], car: [5, 9] }),
  )
  await seedRows(page, 'shoppingCarts', [{ id: 'house:no-vendor' }])
  await seedRows(page, 'cartItems', [
    { id: 'ci-water', cartId: 'house:no-vendor', itemId: 'water', quantity: 2 },
  ])
  await page.evaluate(() => {
    localStorage.setItem('active-location-id:local', 'house')
  })

  // When the user opens House's cart
  await page.goto('/shopping/no-vendor')
  const main = page.getByRole('main')

  // Then Canned beans, stocked only in Go bag, is in the list with its place
  await expect(main.getByText('In Go bag')).toBeVisible()

  // When the user presses Done (aria-label "Done", routes/shopping/$vendorId.tsx)
  // and confirms; the confirm says where the stock goes and asks nothing
  await main.getByRole('button', { name: 'Done' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(
    dialog.getByText(
      'New stock goes to House. You can move it to a sub-location later.',
    ),
  ).toBeVisible()
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(/\/shopping(\?|$)/)

  // Then the 2 bottles went to House, and Go bag and Car are unchanged
  await expect
    .poll(async () => {
      const rows = await readRows(page, 'itemStocks')
      return rows.find((r) => r.id === 'water@house')?.packedQuantity
    })
    .toBe(3)
  const rows = await readRows(page, 'itemStocks')
  expect(rows.find((r) => r.id === 'water@bag')?.packedQuantity).toBe(3)
  expect(rows.find((r) => r.id === 'water@car')?.packedQuantity).toBe(5)
})

test('user can cook on the total view and leave the location itself out', async ({
  page,
}) => {
  // Given Water at House (1) and in Go bag (3), and Car (5); a recipe that
  // uses 2 Water
  await seedTree(page)
  await seedRows(page, 'items', [
    shoppingItem('water', 'Water'),
    shoppingItem('beans', 'Canned beans'),
  ])
  await seedRows(
    page,
    'itemStocks',
    waterAndBeans({ house: [1, 2], bag: [3, 4], car: [5, 9] }),
  )
  await seedRows(page, 'recipes', [
    {
      id: 'soup',
      name: 'Soup',
      items: [{ itemId: 'water', defaultAmount: 2 }],
      createdAt: new Date(now),
      updatedAt: new Date(now),
    },
  ])
  await page.evaluate(() => {
    localStorage.setItem('active-location-id:local', 'house')
  })

  // When the user ticks Soup and presses Done (aria-label "Done",
  // routes/cooking.tsx), unticks House under Water (PlaceChoiceList) and
  // confirms
  await page.goto('/cooking')
  const main = page.getByRole('main')
  await expect(
    main.getByText('1 / 1 in House and its sub-locations'),
  ).toBeVisible()
  await main.getByRole('checkbox', { name: 'Soup' }).click()
  await main.getByRole('button', { name: 'Done' }).click()
  const dialog = page.getByRole('alertdialog')
  const water = dialog.getByRole('group', { name: 'Water' })
  await expect(water.getByRole('checkbox', { name: 'Go bag' })).toBeChecked()
  await water.getByRole('checkbox', { name: 'House' }).click()
  await dialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(dialog).toBeHidden()

  // Then Go bag gave all 2; House and Car are unchanged
  await expect
    .poll(async () => {
      const rows = await readRows(page, 'itemStocks')
      return rows.find((r) => r.id === 'water@bag')?.packedQuantity
    })
    .toBe(1)
  const rows = await readRows(page, 'itemStocks')
  expect(rows.find((r) => r.id === 'water@house')?.packedQuantity).toBe(1)
  expect(rows.find((r) => r.id === 'water@car')?.packedQuantity).toBe(5)
})

test('user can turn on a warning for a sub-location, see the ! on its parent, and mark the items as checked', async ({
  page,
}) => {
  // Given Water in Go bag only (never checked), Flour in Car only, and House
  // as the active location
  await seedTree(page)
  const item = (id: string, name: string) => ({
    id,
    name,
    tagIds: [],
    vendorIds: [],
    targetUnit: 'package',
    packageUnit: 'bottle',
    consumeAmount: 1,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  })
  const stock = (itemId: string, locationId: string) => ({
    id: `${itemId}@${locationId}`,
    itemId,
    locationId,
    isActive: true,
    packedQuantity: 3,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 1,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  })
  await seedRows(page, 'items', [
    item('water', 'Water'),
    item('flour', 'Flour'),
  ])
  await seedRows(page, 'itemStocks', [
    stock('water', 'bag'),
    stock('flour', 'car'),
  ])
  await page.evaluate(() => {
    localStorage.setItem('active-location-id:local', 'house')
    localStorage.setItem('pantryViewPreference', 'list')
  })
  const locations = new LocationsPage(page)

  // When the user turns on "Not checked for a while" on Go bag's page and
  // presses Save
  await openLocationPage(page, 'bag')
  await locations.warningSwitch('Not checked for a while').click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expectSaveDone(page)

  // Then the top bar has the warning button, named with the count (owner
  // review of #763), and it opens the warning panel with Water as a link
  await locations.warningButton('Needs attention: 1 not checked').click()
  const warningPanel = page.getByRole('region', {
    name: 'Warnings for Go bag',
  })
  await expect(
    warningPanel.getByRole('link', { name: 'Water', exact: true }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(warningPanel).toHaveCount(0)

  // And in the Pantry the switcher shows the mark on House (it includes
  // its sub-locations by default), on the trigger and on House's row;
  // Car, with Flour never checked but no switch, has none
  await page.goto('/')
  const pantry = new PantryPage(page)
  await expect(page.getByRole('main').getByText('Water')).toBeVisible()
  // The notes button and the compact switcher show the warning dot and say
  // "needs attention" in their names (owner review of #763 round 3)
  const notesButton = new NotesPanel(page).button()
  await expect(notesButton).toHaveAccessibleName(/, needs attention$/)
  await expect(notesButton.getByTestId('warning-dot')).toBeVisible()
  await expect(locations.switcher()).toHaveAccessibleName(
    'Switch location (current: House), needs attention',
  )
  // The compact switcher shows only below the lg width, as on a phone
  const desktopSize = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  const compactSwitcher = page
    .getByRole('main')
    .getByRole('button', { name: /^Switch location/ })
  await expect(compactSwitcher).toHaveAccessibleName(
    'Switch location (current: House), needs attention',
  )
  await expect(compactSwitcher.getByTestId('warning-dot')).toBeVisible()
  if (desktopSize) await page.setViewportSize(desktopSize)
  // The notes panel lists Water once under House's warnings, naming the bag,
  // with its "Not checked" mark (one list since 2027-01-01)
  const notes = await new NotesPanel(page).open()
  const warnings = notes.getByRole('region', {
    name: 'Needs attention at House',
  })
  await expect(warnings.getByText('1 item: 1 not checked')).toBeVisible()
  await expect(
    warnings.getByRole('listitem').filter({ hasText: 'Water' }),
  ).toHaveText(/^Water in Go bag\s*Not checked$/)
  await page.keyboard.press('Escape')
  await expect(notes).toHaveCount(0)
  await expect(
    locations.warningMark(
      locations.switcher(),
      'Needs attention: 1 not checked',
    ),
  ).toBeVisible()
  await locations.switcher().click()
  const menu = page.getByRole('menu')
  await expect(
    locations.warningMark(
      menu.getByRole('menuitem', { name: /^House/ }),
      'Needs attention: 1 not checked',
    ),
  ).toBeVisible()
  await expect(
    locations.warningMark(menu.getByRole('menuitem', { name: /^Car/ })),
  ).toHaveCount(0)
  await page.keyboard.press('Escape')

  // When the user picks every item in Select mode and presses Mark as checked
  await pantry.getSelectButton().click()
  await pantry.selectAllShown()
  await pantry.getMarkCheckedButton().click()

  // Then the toast names House, the mark goes, and Go bag's row stores the
  // check (Car's row is not touched)
  await expect(
    page.getByText('Marked 1 item as checked at House.'),
  ).toBeVisible()
  await expect(locations.warningMark(locations.switcher())).toHaveCount(0)
  await expect(locations.switcher()).toHaveAccessibleName(
    'Switch location (current: House)',
  )
  await expect(notesButton).toBeVisible()
  await expect(notesButton.getByTestId('warning-dot')).toHaveCount(0)
  const rows = await readRows(page, 'itemStocks')
  expect(rows.find((r) => r.id === 'water@bag')?.lastCheckedAt).toBeInstanceOf(
    Date,
  )
  expect(rows.find((r) => r.id === 'flour@car')?.lastCheckedAt).toBeUndefined()
})
