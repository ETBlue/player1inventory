import { expect, type Page, test } from '@playwright/test'
import { seedRows } from '../helpers/locationSeed'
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
//
// ── THE FIXTURE ──────────────────────────────────────────────────────────────
//
// My Home (the seeded default), House › Go bag › Power, and Car › Trunk box.
// Two branches, and one of them three levels deep, so "opens every level at
// once" and "opens the wrong branch" each fail a test. The rows are written
// to IndexedDB after the first load (`seedRows`): no UI can add a
// sub-location before PR W1b.
//
// Local only: the cloud tree needs the server's `moveLocation` to build, and
// its web flows come with PR W1b (`sub-locations-cloud.spec.ts`).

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
