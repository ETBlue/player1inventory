import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { ItemPage } from '../pages/ItemPage'
import { NotesPanel } from '../pages/NotesPanel'
import { PantryPage } from '../pages/PantryPage'
import { TagsPage } from '../pages/settings/TagsPage'

// A settings link on item tabs, and one Back rule (design
// docs/global/navigation/2026-11-30-settings-link-back-levels-design.md,
// plan task B.9).
//
// The item Tags, Vendors and Recipes tabs have a gear link to the Settings
// list of that kind. Every Back button uses one rule: it goes to the page
// the user came from, but skips pages at the same level or lower. Settings
// is lower than every other page.
//
// | Test | What it proves                                                     |
// |------|--------------------------------------------------------------------|
// | 1    | desktop: Pantry (searched) → Milk Tags → gear → Dairy → Go back →  |
// |      | sidebar Back → Go back lands on the searched Pantry                |
// | 2    | the same on a phone, with the Tags list's own Go back              |
// | 3    | the browser's Back from the Tags list, then the app's Back on the  |
// |      | item, lands on Pantry, not on the Tags list (no loop)              |
// | 4    | Back from the Vendors list skips the Tags list (same level) and    |
// |      | lands on the item Tags tab                                          |
// | 5    | cloud only: the location page's Back goes to the Locations list,   |
// |      | then the sidebar Back goes to Pantry                               |
// | 6    | phone: `/settings` shows the bottom bar (Settings active) and no   |
// |      | Back; General below it has Go back and no bar; Go back returns     |
// |      | to `/settings` (owner request 2026-12-05)                          |
// | 7, 9 | desktop / phone: the cart's gear opens the vendor page; Go back    |
// |      | returns to the cart (owner request 2026-12-06)                     |
// | 8, 10| desktop / phone: Cooking's gear opens the recipe list; the sidebar |
// |      | Back (desktop) or Go back (phone) returns to Cooking               |
// | 11,12| desktop / phone: the Shopping list's gear opens the vendor list;   |
// |      | Back returns to `/shopping` with its sort                          |
// | 13-16| 320 and 390 px phones: the cart, Cooking and Shopping list top     |
// |      | bars stay on one line, the gear is the LAST control (right of Done |
// |      | or the sort button, and next in the Tab order)                     |
// | 17,18| 320 and 390 px phones: the item Tags, Vendors and Recipes tabs:    |
// |      | the gear is right of Save, on one line, next in the Tab order      |
//
// Test 5 is real coverage, not only a smoke run: with the old fixed link to
// the Locations list put back, the sidebar Back on the list finds the
// location page as its opener and goes back there (measured 2026-11-30).
//
// Tests 1 to 4 start on `/?q=milk`, not on `/`. `/` is also the fallback of
// the item page's Back, so a Back that lands on `/` could be the fallback.
// Only the search string proves Back read the page history.
//
// Runs in `local` and `cloud` (`CLOUD_SPECS` in e2e/playwright.config.ts).
// Not in `NEON_SPECS`: no lock, no race and no socket.

const HOME = 'HOME'
const ITEM = 'item-milk'
const TAG_TYPE = 'tagtype-category'
const TAG_DAIRY = 'tag-dairy'
const VENDOR_COSTCO = 'vendor-costco'
const RECIPE_CEREAL = 'recipe-cereal'

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }

const FIXTURE: Fixture = {
  locations: [{ key: HOME, name: 'Home', isDefault: true }],
  vendors: [{ id: VENDOR_COSTCO, name: 'Costco' }],
  tagTypes: [{ id: TAG_TYPE, name: 'Category', color: 'blue' }],
  tags: [{ id: TAG_DAIRY, name: 'Dairy', typeId: TAG_TYPE }],
  items: [
    {
      id: ITEM,
      name: 'Milk',
      tagIds: [TAG_DAIRY],
      vendorIds: [VENDOR_COSTCO],
    },
  ],
  stocks: [{ itemId: ITEM, location: HOME }],
  shelves: [],
  recipes: [
    {
      id: RECIPE_CEREAL,
      name: 'Cereal',
      items: [{ itemId: ITEM, defaultAmount: 1 }],
    },
  ],
}

const CART_PATH = `/shopping/${VENDOR_COSTCO}`

const ITEM_TAGS_PATH = `/items/${ITEM}/tags`

async function seed(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<void> {
  if (baseURL === CLOUD_WEB_URL) await seedCloudFixture(request, FIXTURE)
  else await seedLocalFixture(page, FIXTURE)
}

/** The desktop sidebar (`Sidebar.tsx`, "Sidebar navigation"). */
function sidebar(page: Page) {
  return page.getByRole('navigation', { name: 'Sidebar navigation' })
}

/** The top bar Back of an inner page (`LayoutInnerPages`, `common.goBack`). */
function goBackButton(page: Page) {
  return page.getByRole('button', { name: 'Go back', exact: true })
}

/**
 * The pathname without one trailing slash (an index route ends with `/`).
 * Read with `expect.poll` after a Back, so a wrong landing page fails with
 * its own path.
 */
function pathOf(page: Page): string {
  return new URL(page.url()).pathname.replace(/(.)\/$/, '$1')
}

/**
 * Opens Pantry searched for "milk", then Milk, then its Tags tab. Ends on the
 * item Tags tab with the gear link visible.
 */
async function openMilkTagsFromSearchedPantry(page: Page): Promise<ItemPage> {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  await page.goto('/?q=milk')
  await expect(page.getByPlaceholder('Search items...')).toHaveValue('milk')
  await pantry.getItemCard('Milk').click()
  await page.waitForURL(`**/items/${ITEM}`)
  await page
    .getByRole('navigation', { name: 'Item sections' })
    .getByRole('link', { name: 'Tags', exact: true })
    .click()
  await page.waitForURL(`**${ITEM_TAGS_PATH}`)
  await expect(item.getManageLink('tags')).toBeVisible()
  return item
}

/** Back on the item page lands on Pantry, with the search "milk" kept. */
async function expectSearchedPantry(page: Page) {
  // `expect.poll`, not `waitForURL`: a Back that lands on the wrong page
  // then fails here with the page it landed on, not with a test timeout.
  await expect
    .poll(() => {
      const url = new URL(page.url())
      return `${url.pathname}?q=${url.searchParams.get('q')}`
    })
    .toBe('/?q=milk')
  await expect(page.getByPlaceholder('Search items...')).toHaveValue('milk')
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  // The only cloud cleanup of each test (E2E speed plan, decision D7).
  if (baseURL === CLOUD_WEB_URL) await cleanupCloudData(request)
})

test.afterEach(async ({ page, baseURL }) => {
  if (baseURL === CLOUD_WEB_URL) return
  // Local mode: clear IndexedDB, localStorage and sessionStorage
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
          req.onblocked = () => resolve()
        })
      }),
    )
    localStorage.clear()
    sessionStorage.clear()
  })
})

test.describe('on a desktop', () => {
  test.use({ viewport: DESKTOP })

  test('user can fix a tag from the item Tags tab and come back with Back, on desktop', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given Milk with the tag Dairy, opened from Pantry searched for "milk"
    await seed(page, request, baseURL)
    const item = await openMilkTagsFromSearchedPantry(page)

    // When the user opens Settings › Tags with the gear link, then Dairy
    await item.clickManageLink('tags')
    await new TagsPage(page).clickTagBadgeToNavigate('Dairy')
    await page.waitForURL(`**/settings/household/tags/${TAG_DAIRY}**`)

    // And presses Go back on the tag page
    await goBackButton(page).click()

    // Then the Tags list shows again
    await expect.poll(() => pathOf(page)).toBe('/settings/household/tags')

    // When the user presses the sidebar Back on the Tags list
    await sidebar(page)
      .getByRole('button', { name: 'Back', exact: true })
      .click()

    // Then the item Tags tab shows again, not Pantry and not Settings
    await expect.poll(() => pathOf(page)).toBe(ITEM_TAGS_PATH)
    await expect(item.getManageLink('tags')).toBeVisible()

    // When the user presses Go back on the item
    await goBackButton(page).click()

    // Then Pantry shows, still searched for "milk"
    await expectSearchedPantry(page)
  })

  test('user who uses the browser Back from the Tags list and then the app Back lands on Pantry', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the user went from Pantry to Milk's Tags tab, then to
    // Settings › Tags with the gear link
    await seed(page, request, baseURL)
    const item = await openMilkTagsFromSearchedPantry(page)
    await item.clickManageLink('tags')

    // When the user presses the BROWSER's Back
    await page.goBack()

    // Then the item Tags tab shows again
    await expect.poll(() => pathOf(page)).toBe(ITEM_TAGS_PATH)
    await expect(item.getManageLink('tags')).toBeVisible()

    // When the user presses the app's Go back on the item
    await goBackButton(page).click()

    // Then Pantry shows, not the Tags list again (no loop between the item
    // and Settings)
    await expectSearchedPantry(page)
  })

  test('user goes Back from the Vendors list to the item, past the Tags list', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the user went from Milk's Tags tab to Settings › Tags, then to
    // Settings › Vendors in the sidebar
    await seed(page, request, baseURL)
    const item = await openMilkTagsFromSearchedPantry(page)
    await item.clickManageLink('tags')
    await sidebar(page)
      .getByRole('link', { name: 'Vendors', exact: true })
      .click()
    await page.waitForURL((url) => url.pathname.includes('/vendors'))

    // When the user presses the sidebar Back
    await sidebar(page)
      .getByRole('button', { name: 'Back', exact: true })
      .click()

    // Then the item Tags tab shows. The Tags list is at the same level as
    // the Vendors list, so Back skips it.
    await expect.poll(() => pathOf(page)).toBe(ITEM_TAGS_PATH)
  })

  test('user goes Back from a location page to the Locations list, then to Pantry', async ({
    page,
    request,
    baseURL,
  }) => {
    // Cloud only: the test opens "Home", the cloud name of the first
    // location. (Until 2026-12-07 local mode had no location page; it has
    // one now, with the name only.)
    test.skip(baseURL !== CLOUD_WEB_URL, 'uses the cloud location "Home"')

    // Given the user opened Settings from a searched Pantry, then Locations,
    // then the page of Home
    await seed(page, request, baseURL)
    await page.goto('/?q=milk')
    await expect(page.getByPlaceholder('Search items...')).toHaveValue('milk')
    // The 🏠 link shows the household name in cloud, so find it by address
    await sidebar(page).locator('a[href="/settings/household"]').click()
    await page.waitForURL('**/settings/household')
    await sidebar(page)
      .getByRole('link', { name: 'Locations', exact: true })
      .click()
    await page.waitForURL((url) => url.pathname.includes('/locations'))
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Open Home', exact: true })
      .click()
    await page.waitForURL('**/settings/household/locations/*')

    // When the user presses Back to locations
    await page.getByRole('button', { name: 'Back to locations' }).click()

    // Then the Locations list shows
    await expect.poll(() => pathOf(page)).toBe('/settings/household/locations')

    // When the user presses the sidebar Back
    await sidebar(page)
      .getByRole('button', { name: 'Back', exact: true })
      .click()

    // Then Pantry shows, still searched for "milk". General is at the same
    // level as the Locations list, so Back skips it.
    await expectSearchedPantry(page)
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: PHONE })

  test('user can fix a tag from the item Tags tab and come back with Back, on mobile', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given Milk with the tag Dairy, opened from Pantry searched for "milk"
    await seed(page, request, baseURL)
    const item = await openMilkTagsFromSearchedPantry(page)

    // When the user opens Settings › Tags with the gear link, then Dairy
    await item.clickManageLink('tags')
    await new TagsPage(page).clickTagBadgeToNavigate('Dairy')
    await page.waitForURL(`**/settings/household/tags/${TAG_DAIRY}**`)

    // And presses Go back on the tag page
    await goBackButton(page).click()

    // Then the Tags list shows again
    await expect.poll(() => pathOf(page)).toBe('/settings/household/tags')

    // When the user presses the Tags list's own Go back (phone only)
    await goBackButton(page).click()

    // Then the item Tags tab shows again, not the settings menu
    await expect.poll(() => pathOf(page)).toBe(ITEM_TAGS_PATH)
    await expect(item.getManageLink('tags')).toBeVisible()

    // When the user presses Go back on the item
    await goBackButton(page).click()

    // Then Pantry shows, still searched for "milk"
    await expectSearchedPantry(page)
  })

  // Owner request 2026-12-05: `/settings` is one of the four bottom bar tab
  // pages, so on a phone it shows the bottom bar and has no Back. Every page
  // below it keeps its Back and has no bottom bar. Each absence is checked
  // AFTER a present thing (the page title, the Go back button): an absent bar
  // on a page still loading would prove nothing.
  test('user on a phone sees the bottom bar and no Back on the settings menu, and Back with no bar below it', async ({
    page,
  }) => {
    const bottomBar = page.getByRole('navigation', {
      name: 'Bottom navigation',
    })
    const h1 = page.getByRole('heading', { level: 1 })

    // Given the user opens the settings menu on a phone
    await page.goto('/settings')

    // Then it has one h1, its title, and the bottom bar with Settings active
    await expect(h1).toHaveText(['Settings'])
    await expect(bottomBar).toBeVisible()
    await expect(
      bottomBar.getByRole('link', { name: 'Settings', exact: true }),
    ).toHaveClass(/text-foreground-emphasized/)
    await expect(
      bottomBar.getByRole('link', { name: 'Pantry', exact: true }),
    ).toHaveClass(/text-foreground-muted/)

    // And no Back button in its top bar
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0)
    await expect(goBackButton(page)).toHaveCount(0)

    // When the user opens General, a page below the settings menu
    await page
      .getByRole('main')
      .getByRole('link', { name: /General/ })
      .click()
    await expect.poll(() => pathOf(page)).toBe('/settings/household')

    // Then it has its Go back, and no bottom bar
    await expect(goBackButton(page)).toBeVisible()
    await expect(bottomBar).toHaveCount(0)

    // When the user presses Go back
    await goBackButton(page).click()

    // Then the settings menu shows again, with the bottom bar
    await expect.poll(() => pathOf(page)).toBe('/settings')
    await expect(h1).toHaveText(['Settings'])
    await expect(bottomBar).toBeVisible()
  })
})

// The gear on the cart page and on Cooking (owner request 2026-12-06).
// The cart page's gear opens the vendor's settings page (level 6); Cooking's
// opens the recipe list (level 5). Back returns to the page it came from:
// the cart is level 2 and Cooking level 1, both higher. Each Back target
// differs from that page's own fallback (the Vendors list, the settings
// menu), so landing on it proves Back read the page history.

/** The cart page's gear (`shopping/$vendorId.tsx`, "Vendor settings"). */
function cartGear(page: Page) {
  return page.getByRole('link', { name: 'Vendor settings', exact: true })
}

/** Cooking's gear (`cooking.tsx`, `settings.recipes.manage`). */
function cookingGear(page: Page) {
  return page
    .getByRole('main')
    .getByRole('link', { name: 'Manage recipes', exact: true })
}

/**
 * The page's notes button in the top bar (`NotesButton`, `notes.button`):
 * "Notes", "Notes, new" or "Notes, empty". A Cooking recipe card's button is "Notes for
 * {name}", so it does not match.
 */
function notesButton(page: Page) {
  return new NotesPanel(page).button()
}

/** The top bar Done button of the cart and of Cooking (`common.done`). */
function doneButton(page: Page) {
  return page.getByRole('button', { name: 'Done', exact: true })
}

test.describe('the cart and Cooking gear, on a desktop', () => {
  test.use({ viewport: DESKTOP })

  test('user goes from a cart to its vendor settings and Back to the cart, on desktop', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the Costco cart is open
    await seed(page, request, baseURL)
    await page.goto(CART_PATH)

    // When the user presses the gear in the top bar
    await cartGear(page).click()

    // Then the Costco settings page shows
    await expect
      .poll(() => pathOf(page))
      .toBe(`/settings/household/vendors/${VENDOR_COSTCO}`)

    // When the user presses Go back there
    await goBackButton(page).click()

    // Then the cart shows again, not the Vendors list (the page's fallback)
    await expect.poll(() => pathOf(page)).toBe(CART_PATH)
    await expect(cartGear(page)).toBeVisible()
  })

  test('user goes from Cooking to the recipe list and Back to Cooking, on desktop', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given Cooking is open
    await seed(page, request, baseURL)
    await page.goto('/cooking')
    await expect(page.getByRole('checkbox', { name: 'Cereal' })).toBeVisible()

    // When the user presses the gear in the top bar
    await cookingGear(page).click()

    // Then the recipe list shows
    await expect.poll(() => pathOf(page)).toBe('/settings/household/recipes')

    // When the user presses the sidebar Back (the list has no Go back on a
    // desktop)
    await sidebar(page)
      .getByRole('button', { name: 'Back', exact: true })
      .click()

    // Then Cooking shows again, not the settings menu (the list's fallback)
    await expect.poll(() => pathOf(page)).toBe('/cooking')
    await expect(cookingGear(page)).toBeVisible()
  })
})

test.describe('the cart and Cooking gear, on a phone', () => {
  test.use({ viewport: PHONE })

  test('user goes from a cart to its vendor settings and Back to the cart, on mobile', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the Costco cart is open on a phone
    await seed(page, request, baseURL)
    await page.goto(CART_PATH)

    // When the user presses the gear, then Go back on the vendor page
    await cartGear(page).click()
    await expect
      .poll(() => pathOf(page))
      .toBe(`/settings/household/vendors/${VENDOR_COSTCO}`)
    await goBackButton(page).click()

    // Then the cart shows again
    await expect.poll(() => pathOf(page)).toBe(CART_PATH)
    await expect(cartGear(page)).toBeVisible()
  })

  test('user goes from Cooking to the recipe list and Back to Cooking, on mobile', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given Cooking is open on a phone
    await seed(page, request, baseURL)
    await page.goto('/cooking')
    await expect(page.getByRole('checkbox', { name: 'Cereal' })).toBeVisible()

    // When the user presses the gear, then the list's own Go back
    await cookingGear(page).click()
    await expect.poll(() => pathOf(page)).toBe('/settings/household/recipes')
    await goBackButton(page).click()

    // Then Cooking shows again
    await expect.poll(() => pathOf(page)).toBe('/cooking')
    await expect(cookingGear(page)).toBeVisible()
  })
})

/** The Shopping list's gear (`shopping/index.tsx`, `settings.vendors.manage`). */
function shoppingGear(page: Page) {
  return page
    .getByRole('main')
    .getByRole('link', { name: 'Manage vendors', exact: true })
}

/** The Shopping list sorted by name, ascending: not the fallback sort. */
const SHOPPING_SORTED = '/shopping?sort=alpha&dir=asc'

test.describe('the Shopping list gear', () => {
  test('user goes from the Shopping list to the vendor list and Back to Shopping, on desktop', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the Shopping list, sorted by name
    await page.setViewportSize(DESKTOP)
    await seed(page, request, baseURL)
    await page.goto(SHOPPING_SORTED)

    // When the user presses the gear in the top bar
    await shoppingGear(page).click()

    // Then the vendor list shows
    await expect.poll(() => pathOf(page)).toBe('/settings/household/vendors')

    // When the user presses the sidebar Back
    await sidebar(page)
      .getByRole('button', { name: 'Back', exact: true })
      .click()

    // Then the Shopping list shows again, with its sort (the fallback would
    // be the settings menu, or Shopping sorted by recent)
    await expect.poll(() => pathOf(page)).toBe('/shopping')
    await expect
      .poll(() => new URL(page.url()).search)
      .toBe('?sort=alpha&dir=asc')
    await expect(shoppingGear(page)).toBeVisible()
  })

  test('user goes from the Shopping list to the vendor list and Back to Shopping, on mobile', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the Shopping list on a phone, sorted by name
    await page.setViewportSize(PHONE)
    await seed(page, request, baseURL)
    await page.goto(SHOPPING_SORTED)

    // When the user presses the gear, then the list's own Go back
    await shoppingGear(page).click()
    await expect.poll(() => pathOf(page)).toBe('/settings/household/vendors')
    await goBackButton(page).click()

    // Then the Shopping list shows again, with its sort
    await expect.poll(() => pathOf(page)).toBe('/shopping')
    await expect
      .poll(() => new URL(page.url()).search)
      .toBe('?sort=alpha&dir=asc')
    await expect(shoppingGear(page)).toBeVisible()
  })
})

// The gear is the LAST control of each top bar (owner request 2026-12-06):
// after Cancel and Done on the cart and on Cooking, after the sort controls
// on the Shopping list, after Save on the item Tags, Vendors and Recipes
// tabs. Since #570 (notes plan PR 7) the Notes button sits between them on
// the cart, Cooking and the Shopping list: Done (or the sort direction
// button), then Notes, then the gear (apps/web/src/routes/CLAUDE.md, *Notes
// on Pantry, Shopping and Cooking*: "before the settings link"). Checked at
// the two phone widths.
for (const width of [320, 390]) {
  test.describe(`the top bar gear, on a ${width} px phone`, () => {
    test.use({ viewport: { width, height: 640 } })

    /**
     * `controls` are the last controls of a top bar, in order, the gear
     * last. Each one is fully on screen, all on one line (their tops within
     * 4 px of the gear's). Each one is right of the one before it, and Tab
     * from each one goes to the next. So the gear is last, on screen and in
     * the Tab order. The page does not scroll sideways.
     */
    async function expectGearLast(page: Page, controls: Locator[]) {
      const [first, ...rest] = controls
      const gear = controls[controls.length - 1]
      if (!first || !gear || rest.length === 0) {
        throw new Error('give the controls before the gear, then the gear')
      }
      const gearBox = await gear.boundingBox()
      if (!gearBox) throw new Error('the gear has no box')
      let before = first
      for (const control of rest) {
        await expect(before).toBeInViewport({ ratio: 1 })
        await expect(control).toBeInViewport({ ratio: 1 })
        const beforeBox = await before.boundingBox()
        const box = await control.boundingBox()
        if (!beforeBox || !box) {
          throw new Error('a top bar control has no box')
        }
        expect(Math.abs(beforeBox.y - gearBox.y)).toBeLessThanOrEqual(4)
        expect(Math.abs(box.y - gearBox.y)).toBeLessThanOrEqual(4)
        expect(box.x).toBeGreaterThanOrEqual(beforeBox.x + beforeBox.width - 1)
        before = control
      }
      await first.focus()
      for (const next of rest) {
        await page.keyboard.press('Tab')
        await expect(next).toBeFocused()
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width)
    }

    test(`user on a ${width} px phone sees the gear last, after Cancel and Done, on the cart and on Cooking`, async ({
      page,
      request,
      baseURL,
    }) => {
      // Given the Costco cart with Milk in it, so Cancel and Done both show
      await seed(page, request, baseURL)
      await page.goto(CART_PATH)
      await page.getByLabel('Add Milk').click()
      await expect(page.getByLabel('Remove Milk')).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Cancel', exact: true }),
      ).toBeVisible()

      // Then the cart's top bar stays on one line: Done, Notes, the gear
      await expectGearLast(page, [
        doneButton(page),
        notesButton(page),
        cartGear(page),
      ])

      // Given Cooking with Cereal checked, so Cancel and Done both show
      await page.goto('/cooking')
      await page.getByRole('checkbox', { name: 'Cereal' }).click()
      await expect(
        page.getByRole('button', { name: 'Cancel', exact: true }),
      ).toBeVisible()

      // Then Cooking's top bar stays on one line: Done, Notes, the gear
      await expectGearLast(page, [
        doneButton(page),
        notesButton(page),
        cookingGear(page),
      ])
    })

    test(`user on a ${width} px phone sees the gear last on the Shopping list`, async ({
      page,
      request,
      baseURL,
    }) => {
      // Given the Shopping list
      await seed(page, request, baseURL)
      await page.goto('/shopping')

      // Then its top bar stays on one line: the sort direction button,
      // Notes, the gear
      await expectGearLast(page, [
        page.getByRole('button', { name: /^(Asc|Desc)$/ }),
        notesButton(page),
        shoppingGear(page),
      ])
    })

    test(`user on a ${width} px phone sees the gear last, after Save, on the item Tags, Vendors and Recipes tabs`, async ({
      page,
      request,
      baseURL,
    }) => {
      // Given Milk, which has the tag Dairy, the vendor Costco and is in the
      // recipe Cereal
      await seed(page, request, baseURL)
      const item = new ItemPage(page)

      for (const { tab, badge } of [
        { tab: 'tags', badge: 'Dairy' },
        { tab: 'vendors', badge: 'Costco' },
        { tab: 'recipes', badge: 'Cereal' },
      ] as const) {
        // When the user opens the tab and presses its one badge, so Save
        // turns on (a disabled Save cannot take the focus)
        await page.goto(`/items/${ITEM}/${tab}`)
        await page
          .getByRole('button', { name: badge, exact: true, pressed: true })
          .click()
        const save = page.getByRole('button', { name: 'Save', exact: true })
        await expect(save).toBeEnabled()

        // Then the top bar stays on one line, with the gear after Save
        await expectGearLast(page, [save, item.getManageLink(tab)])
      }
    })
  })
}
