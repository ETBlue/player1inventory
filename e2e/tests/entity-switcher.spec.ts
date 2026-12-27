import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL } from '../constants'
import {
  AXE_OPTIONS,
  checkDialogA11y,
  KNOWN_TAG_PILL_CONTRAST,
} from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { SEVERAL_ROUND_TRIPS_MS } from '../helpers/timeouts'

// The entity name in the top bar is a switcher (design
// docs/global/navigation/2026-12-05-entity-switcher-design.md, plan task E.8).
//
// | Test | What it proves                                                        |
// |------|-----------------------------------------------------------------------|
// | 1    | Pantry shelf → shelf; the browser's Back then opens the shelf list,   |
// |      | not the first shelf (the switch replaced the history entry)           |
// | 2    | cart → cart; Go back opens the Shopping list with the sort it had     |
// | 3    | tag → tag on the Items tab keeps the tab; the browser's Back opens    |
// |      | the Tags list                                                         |
// | 4    | unsaved changes on the Info tab: the dialog asks, Discard switches    |
// | 5    | the search box keeps only the matching rows, in list order            |
// | 6, 7 | axe, light and dark: the tag page closed, then the open list alone,  |
// |      | with the inverse pill of the child tag Cheese highlighted. Light mode |
// |      | leaves the tag pills out of color-contrast only (the known palette    |
// |      | defect, KNOWN_TAG_PILL_CONTRAST); dark mode checks them               |
// | 8    | a 320 px phone: the open list fits the screen                         |
// | 9    | location page → location page; Back still opens the Locations list   |
// | 10, 11 | axe, light and dark: the open location list                         |
// | 12   | a 390 px phone: household settings page → page from the title; the   |
// |      | list is the sidebar's (Members and Activity only in cloud); Go back  |
// |      | opens /settings                                                       |
// | 13, 14 | axe, light and dark: the Vendors list page, then its open title list |
//
// Runs in `local` and `cloud` (`CLOUD_SPECS`). Not in `NEON_SPECS`: no lock,
// no race and no socket.

const HOME = 'HOME'
const OFFICE = 'OFFICE'
const COSTCO = 'vendor-costco'
const ALDI = 'vendor-aldi'
const TYPE_CATEGORY = 'tagtype-category'
const TYPE_STORAGE = 'tagtype-storage'
const DAIRY = 'tag-dairy'
const FRIDGE = 'tag-fridge'
const FRUIT = 'tag-fruit'
const CHEESE = 'tag-cheese'
const ZETA = 'shelf-zeta'
const MID = 'shelf-mid'

// Shelf `order` is not the name order; tags are grouped by type
const FIXTURE: Fixture = {
  // The Office: a second page for the location title switcher. Lower case
  // on purpose: location names show as stored
  locations: [
    { key: HOME, name: 'Home', isDefault: true },
    { key: OFFICE, name: 'my Office' },
  ],
  vendors: [
    { id: COSTCO, name: 'Costco' },
    { id: ALDI, name: 'Aldi' },
  ],
  tagTypes: [
    { id: TYPE_CATEGORY, name: 'Category', color: 'blue' },
    { id: TYPE_STORAGE, name: 'Storage', color: 'green' },
  ],
  tags: [
    { id: DAIRY, name: 'Dairy', typeId: TYPE_CATEGORY },
    { id: CHEESE, name: 'Cheese', typeId: TYPE_CATEGORY, parentId: DAIRY },
    { id: FRUIT, name: 'Fruit', typeId: TYPE_CATEGORY },
    { id: FRIDGE, name: 'Fridge', typeId: TYPE_STORAGE },
  ],
  items: [
    { id: 'item-milk', name: 'Milk', tagIds: [DAIRY], vendorIds: [COSTCO] },
    { id: 'item-apple', name: 'Apple', tagIds: [FRUIT], vendorIds: [ALDI] },
  ],
  stocks: [
    { itemId: 'item-milk', location: HOME },
    { itemId: 'item-apple', location: HOME },
  ],
  shelves: [
    {
      id: ZETA,
      name: 'Zeta',
      type: 'selection',
      order: 0,
      itemIds: ['item-milk'],
    },
    {
      id: MID,
      name: 'Mid',
      type: 'selection',
      order: 1,
      itemIds: ['item-apple'],
    },
  ],
  recipes: [],
}

/** Seeds the fixture. Answers the real location ids, by fixture key. */
async function seed(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<Record<string, string>> {
  if (baseURL === CLOUD_WEB_URL) return await seedCloudFixture(request, FIXTURE)
  return await seedLocalFixture(page, FIXTURE)
}

/** The title switcher: the button inside the page h1. */
function switcher(page: Page, name: string) {
  return page.getByRole('heading', { level: 1 }).getByRole('button', {
    name,
    exact: true,
  })
}

/** The open list (a popover, `role="dialog"`). */
function switcherList(page: Page) {
  return page.getByRole('dialog')
}

async function optionNames(page: Page): Promise<string[]> {
  const texts = await switcherList(page).getByRole('option').allTextContents()
  return texts.map((t) => t.replace('(current)', '').trim())
}

/** The pathname without one trailing slash, plus the search string. */
function urlOf(page: Page): string {
  const url = new URL(page.url())
  return url.pathname.replace(/(.)\/$/, '$1') + url.search
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) await cleanupCloudData(request)
})

test.afterEach(async ({ page, baseURL }) => {
  if (baseURL === CLOUD_WEB_URL) return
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

test('user can switch to another shelf from the title, and Back still opens the shelf list', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the Pantry shelf list, and the shelf Zeta opened from it
  await seed(page, request, baseURL)
  await page.goto('/?groupBy=shelf')
  await page.getByRole('button', { name: 'Zeta', exact: true }).click()
  await expect(switcher(page, 'Zeta')).toBeVisible()

  // When the user opens the title's list: the shelves in shelf order, then
  // Unsorted (it is empty here, so it sinks to the end)
  await switcher(page, 'Zeta').click()
  expect(await optionNames(page)).toEqual(['Zeta', 'Mid', 'Unsorted'])

  // And picks Mid
  await switcherList(page).getByRole('option', { name: 'Mid' }).click()
  await expect(switcher(page, 'Mid')).toBeVisible()
  await expect.poll(() => urlOf(page)).toBe(`/?groupBy=shelf&id=${MID}`)

  // Then the browser's Back opens the list: the switch replaced Zeta
  await page.goBack()
  await expect.poll(() => urlOf(page)).toBe('/?groupBy=shelf')
})

test('user can switch to another cart from the title, and Back keeps the Shopping sort', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the Shopping list sorted by name, and the Costco cart opened from it
  await seed(page, request, baseURL)
  await page.goto('/shopping?sort=alpha&dir=desc')
  await page.getByRole('button', { name: /Costco/ }).click()
  await expect(switcher(page, 'Costco')).toBeVisible()

  // When the user picks Aldi in the title's list (A to Z, as the list)
  await switcher(page, 'Costco').click()
  expect(await optionNames(page)).toEqual(['Aldi', 'Costco'])
  await switcherList(page).getByRole('option', { name: 'Aldi' }).click()
  await expect(switcher(page, 'Aldi')).toBeVisible()
  await expect.poll(() => urlOf(page)).toBe(`/shopping/${ALDI}`)

  // Then Go back opens the Shopping list with its sort. The fallback is
  // sorted by recent, so only the history gives `sort=alpha`.
  await page.getByRole('button', { name: 'Go back', exact: true }).click()
  await expect.poll(() => urlOf(page)).toBe('/shopping?sort=alpha&dir=desc')
})

test('user who switches tags on the Items tab stays on the Items tab', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the Tags list, then the Dairy tag's Items tab
  await seed(page, request, baseURL)
  await page.goto('/settings/household/tags')
  await page.goto(`/settings/household/tags/${DAIRY}/items`)
  await expect(switcher(page, 'Dairy')).toBeVisible()

  // When the user picks Fridge in the title's list (grouped by tag type)
  await switcher(page, 'Dairy').click()
  await expect(
    switcherList(page).getByRole('group', { name: 'Storage' }),
  ).toBeVisible()
  expect(await optionNames(page)).toEqual([
    'Dairy',
    'Cheese',
    'Fruit',
    'Fridge',
  ])
  await switcherList(page).getByRole('option', { name: 'Fridge' }).click()

  // Then Fridge's Items tab shows
  await expect
    .poll(() => urlOf(page))
    .toBe(`/settings/household/tags/${FRIDGE}/items`)
  await expect(switcher(page, 'Fridge')).toBeVisible()

  // And the browser's Back opens the Tags list, not Dairy
  await page.goBack()
  await expect.poll(() => urlOf(page)).toBe('/settings/household/tags')
})

test('user with unsaved changes is asked before a switch, and Discard switches', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the Dairy tag's Info tab with a changed name
  await seed(page, request, baseURL)
  await page.goto(`/settings/household/tags/${DAIRY}`)
  const name = page.locator('#tag-name')
  await expect(name).toHaveValue('Dairy')
  await name.fill('Dairy things')

  // When the user picks Fridge in the title's list
  await switcher(page, 'Dairy').click()
  await switcherList(page).getByRole('option', { name: 'Fridge' }).click()

  // Then the unsaved changes dialog asks first, and the page stays
  await expect(
    page.getByRole('alertdialog').getByRole('heading', {
      name: 'Unsaved changes',
    }),
  ).toBeVisible()
  expect(urlOf(page)).toBe(`/settings/household/tags/${DAIRY}`)

  // When the user discards
  await page.getByRole('button', { name: 'Discard' }).click()

  // Then Fridge's Info tab shows, with its own name
  await expect
    .poll(() => urlOf(page))
    .toBe(`/settings/household/tags/${FRIDGE}`)
  await expect(page.locator('#tag-name')).toHaveValue('Fridge')
})

test('user can search the title list', async ({ page, request, baseURL }) => {
  await seed(page, request, baseURL)
  await page.goto(`/settings/household/tags/${DAIRY}`)
  await switcher(page, 'Dairy').click()

  // The search box is first, and has the focus
  const search = switcherList(page).getByRole('combobox', {
    name: 'Search tags',
  })
  await expect(search).toBeFocused()
  await search.fill('fr')

  // Only the rows with "fr", in list order
  await expect(switcherList(page).getByRole('option')).toHaveCount(2)
  expect(await optionNames(page)).toEqual(['Fruit', 'Fridge'])

  // After typing no row is highlighted (the `SuggestionList` rule), so
  // the first ArrowDown goes to Fruit and the second to Fridge; Enter picks
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect
    .poll(() => urlOf(page))
    .toBe(`/settings/household/tags/${FRIDGE}`)
})

test('user can clear the title search with Escape, and close the list with a second Escape', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the tag list open with a search typed (design guide, Patterns ›
  // Search: Escape clears the text first)
  await seed(page, request, baseURL)
  await page.goto(`/settings/household/tags/${DAIRY}`)
  await switcher(page, 'Dairy').click()
  const search = switcherList(page).getByRole('combobox', {
    name: 'Search tags',
  })
  await search.fill('fr')
  await expect(switcherList(page).getByRole('option')).toHaveCount(2)

  // When an IME composition ends with Escape (a synthetic key, the way a
  // Zhuyin or Pinyin keyboard marks it), nothing happens
  await search.dispatchEvent('keydown', {
    key: 'Escape',
    isComposing: true,
    bubbles: true,
    cancelable: true,
  })
  await expect(search).toHaveValue('fr')
  await expect(switcherList(page)).toBeVisible()

  // When the person presses Escape: the text is cleared, the list stays
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await expect(switcherList(page)).toBeVisible()
  await expect
    .poll(async () => (await optionNames(page)).length)
    .toBeGreaterThan(2)

  // When the person presses Escape again: the list closes, the focus goes
  // back to the name
  await page.keyboard.press('Escape')
  await expect(switcherList(page)).toHaveCount(0)
  await expect(switcher(page, 'Dairy')).toBeFocused()
})

test('user can find a title row with a full-width query', async ({
  page,
  request,
  baseURL,
}) => {
  // A Zhuyin keyboard in full-width mode types ｆｒ
  await seed(page, request, baseURL)
  await page.goto(`/settings/household/tags/${DAIRY}`)
  await switcher(page, 'Dairy').click()

  await switcherList(page)
    .getByRole('combobox', { name: 'Search tags' })
    .fill('ｆｒ ')

  await expect(switcherList(page).getByRole('option')).toHaveCount(2)
  expect(await optionNames(page)).toEqual(['Fruit', 'Fridge'])
})

async function scanTagSwitcher(
  page: Page,
  { theme }: { theme: 'light' | 'dark' },
) {
  await expect(switcher(page, 'Dairy')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await injectAxe(page)
  // The page with the list closed, then the open list alone (a Radix
  // portal: a whole-page scan with it open can fail `aria-hidden-focus`)
  await checkA11y(page, undefined, AXE_OPTIONS)
  await switcher(page, 'Dairy').click()
  await expect(switcherList(page).getByRole('option').first()).toBeVisible()
  // The tag rows are pills in the tag type's color, and the child tag
  // Cheese has its tree line
  const cheese = switcherList(page).getByRole('option', { name: 'Cheese' })
  await expect(cheese.getByTestId('tag-tree-line')).toHaveCount(1)
  // The highlight starts on Dairy (a filled pill); one step down puts it
  // on Cheese, so the scan also sees an inverse pill on a highlighted row
  await page.keyboard.press('ArrowDown')
  await expect(cheese).toHaveAttribute('aria-selected', 'true')
  // Light mode: the tag palette is a known contrast defect, waiting for an
  // owner decision (`KNOWN_TAG_PILL_CONTRAST`). Dark mode checks the pills
  await checkDialogA11y(
    page,
    '[role="dialog"]',
    theme === 'light' ? KNOWN_TAG_PILL_CONTRAST : [],
  )
}

test('user can use the title switcher without accessibility violations', async ({
  page,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)
  await page.goto(`/settings/household/tags/${DAIRY}`)
  await scanTagSwitcher(page, { theme: 'light' })
})

test('user can use the title switcher without accessibility violations in dark mode', async ({
  page,
  request,
  baseURL,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('theme-preference', 'dark')
  })
  await seed(page, request, baseURL)
  await page.goto(`/settings/household/tags/${DAIRY}`)
  await scanTagSwitcher(page, { theme: 'dark' })
})

test.describe('on a 320 px phone', () => {
  test.use({ viewport: { width: 320, height: 640 } })

  test('user sees the whole title list on a narrow phone', async ({
    page,
    request,
    baseURL,
  }) => {
    await seed(page, request, baseURL)
    await page.goto(`/shopping/${COSTCO}`)
    await switcher(page, 'Costco').click()
    await expect(switcherList(page).getByRole('option').first()).toBeVisible()

    // The list is inside the screen, left and right
    const box = await switcherList(page).boundingBox()
    expect(box).not.toBeNull()
    if (!box) return
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    // And the page itself does not scroll sideways
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    )
    expect(scrollWidth).toBeLessThanOrEqual(320)
  })
})

// The location page and the household settings pages (owner request
// 2026-12-10). The location list is the Settings › Locations list, in its
// order; the settings page list is the household sidebar's.

test('user can switch to another location page from the title, and Back still opens the Locations list', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the Locations list, then the Home location page opened from it
  const ids = await seed(page, request, baseURL)
  await page.goto('/settings/household/locations')
  await page.getByRole('link', { name: 'Open Home' }).click()
  await expect(switcher(page, 'Home')).toBeVisible()

  // When the user opens the title: the locations in the list's order, names
  // as stored
  await switcher(page, 'Home').click()
  expect(await optionNames(page)).toEqual(['Home', 'my Office'])

  // And picks the Office
  await switcherList(page).getByRole('option', { name: 'my Office' }).click()

  // Then the Office page shows, with its own name in the field
  await expect(switcher(page, 'my Office')).toBeVisible()
  await expect
    .poll(() => urlOf(page))
    .toBe(`/settings/household/locations/${ids[OFFICE]}`)
  await expect(
    page.getByRole('main').getByRole('textbox', { name: 'Name', exact: true }),
  ).toHaveValue('my Office')

  // And the browser's Back opens the list: the switch replaced Home
  await page.goBack()
  await expect.poll(() => urlOf(page)).toBe('/settings/household/locations')
})

async function scanLocationSwitcher(page: Page) {
  await expect(switcher(page, 'Home')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await injectAxe(page)
  await checkA11y(page, undefined, AXE_OPTIONS)
  // The open list alone (a Radix portal, like the tag scan above)
  await switcher(page, 'Home').click()
  await expect(switcherList(page).getByRole('option').first()).toBeVisible()
  await checkDialogA11y(page, '[role="dialog"]')
}

test('user can use the location title switcher without accessibility violations', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  await page.goto(`/settings/household/locations/${ids[HOME]}`)
  await scanLocationSwitcher(page)
})

test('user can use the location title switcher without accessibility violations in dark mode', async ({
  page,
  request,
  baseURL,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('theme-preference', 'dark')
  })
  const ids = await seed(page, request, baseURL)
  await page.goto(`/settings/household/locations/${ids[HOME]}`)
  await scanLocationSwitcher(page)
})

test.describe('household settings pages on a phone', () => {
  // A phone: the top bar has Back, and there is no sidebar
  test.use({ viewport: { width: 390, height: 844 } })

  test('user can switch to another household settings page from the title, and Go back still opens the settings menu', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the settings menu, then Tags opened from it
    await seed(page, request, baseURL)
    await page.goto('/settings')
    await page.getByRole('link', { name: /^Tags/ }).click()
    await expect(switcher(page, 'Tags')).toBeVisible()
    // The whole name shows, not "T…": its text is not cut off
    const clipped = await switcher(page, 'Tags')
      .locator('span')
      .first()
      .evaluate((el) => el.scrollWidth > el.clientWidth)
    expect(clipped).toBe(false)

    // When the user opens the title: the household sidebar's pages, in its
    // order. Members, Suggested links and Activity are cloud only
    await switcher(page, 'Tags').click()
    // Activity shows only after `canReadActivity` loads
    // (householdSettingsPages.ts), so poll: one read can be too early
    const cloud = baseURL === CLOUD_WEB_URL
    await expect
      .poll(() => optionNames(page), { timeout: SEVERAL_ROUND_TRIPS_MS })
      .toEqual([
        'General',
        ...(cloud ? ['Members'] : []),
        'Locations',
        'Shelves',
        'Vendors',
        'Recipes',
        'Tags',
        'Nutrients',
        'Effects',
        'Missing names',
        ...(cloud ? ['Suggested links', 'Activity'] : []),
      ])

    // And picks Vendors
    await switcherList(page).getByRole('option', { name: 'Vendors' }).click()

    // Then the Vendors list shows
    await expect(switcher(page, 'Vendors')).toBeVisible()
    await expect.poll(() => urlOf(page)).toBe('/settings/household/vendors')

    // And Go back opens the settings menu: the switch replaced Tags
    await page.getByRole('button', { name: 'Go back', exact: true }).click()
    await expect.poll(() => urlOf(page)).toBe('/settings')
  })

  // The Vendors list, not Tags: the Tags list shows tag pills, which fail
  // color-contrast in light mode (the known tag palette defect,
  // KNOWN_TAG_PILL_CONTRAST), and that is not what this scan is about
  async function scanSettingsPageSwitcher(page: Page) {
    await page.goto('/settings/household/vendors')
    await expect(switcher(page, 'Vendors')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
    await switcher(page, 'Vendors').click()
    await expect(switcherList(page).getByRole('option').first()).toBeVisible()
    await checkDialogA11y(page, '[role="dialog"]')
  }

  test('user can use the settings page title switcher without accessibility violations', async ({
    page,
    request,
    baseURL,
  }) => {
    await seed(page, request, baseURL)
    await scanSettingsPageSwitcher(page)
  })

  test('user can use the settings page title switcher without accessibility violations in dark mode', async ({
    page,
    request,
    baseURL,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('theme-preference', 'dark')
    })
    await seed(page, request, baseURL)
    await scanSettingsPageSwitcher(page)
  })
})
