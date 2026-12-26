import { expect, type Page, test } from '@playwright/test'
import { seedRows } from '../helpers/locationSeed'
import { expectSaveDone } from '../helpers/saveDone'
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
// | 5 | Add inside (PR W1b) | "Add a location inside House" makes a child of House |
// | 6 | Parent location (PR W1b, owner review of #732) | the field and Save move Go bag, with Power, into Car |
// | 7 | "My Home" (PR W1b, N11) | its Parent location field is turned off, with the reason |
// | 8 | delete with sub-locations (PR W1b) | the default moves them up; "Delete them too" removes them |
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

test('user can add a location inside another one', async ({ page }) => {
  // Given the House page
  await seedTree(page)
  await openLocationPage(page, 'house')

  // When the user adds "Kitchen" inside House
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Add a location inside House' })
    .click()
  const dialog = page.getByRole('dialog', {
    name: 'Add a location inside House',
  })
  await dialog.getByRole('textbox').fill('Kitchen')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  // Then Settings › Locations shows Kitchen inside House
  const locations = new LocationsPage(page)
  await locations.navigateTo()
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
