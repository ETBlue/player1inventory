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

// Bug 2026-12-06 (docs/global/bugs/2026-12-06-bug-back-scroll-position.md):
// Back from a shelf, vendor or recipe view, or from a cart page, put the list
// it came from back at the top. Runs in `local` and `cloud`.
//
// Scroll is real only in a browser: jsdom has no layout. The unit test
// `apps/web/src/hooks/backScrollPosition.test.tsx` covers the same flow with a
// stored `scrollTop`; this spec proves the position in real pixels.
//
// The scroll container is found from a card (its nearest `overflow-y-auto`
// ancestor), not by a test id, so the locator resolves with or without the
// fix and a broken fix fails on the number.

const PHONE = { width: 390, height: 844 }
const DESKTOP = { width: 1280, height: 800 }

const COUNT = 25
const pad = (n: number) => String(n).padStart(2, '0')
const MILK = 'bbbbbbbb-0000-0000-0000-000000000001'
const vendorId = (n: number) => `aaaaaaaa-0000-0000-0000-0000000000${pad(n)}`
const shelfId = (n: number) => `cccccccc-0000-0000-0000-0000000000${pad(n)}`
const recipeId = (n: number) => `dddddddd-0000-0000-0000-0000000000${pad(n)}`
const range = Array.from({ length: COUNT }, (_, i) => i + 1)

// 25 rows of each kind: more than a phone or a desktop screen shows, so every
// list scrolls. Milk is sold by every vendor, sits on every shelf and is in
// every recipe, so every row is "stocked here" and no divider moves rows.
const FIXTURE: Fixture = {
  locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
  vendors: range.map((n) => ({ id: vendorId(n), name: `Vendor ${pad(n)}` })),
  items: [
    {
      id: MILK,
      name: 'Milk',
      vendorIds: range.map(vendorId),
      targetUnit: 'package',
      consumeAmount: 1,
    },
  ],
  stocks: [{ itemId: MILK, location: 'HOME' }],
  shelves: range.map((n) => ({
    id: shelfId(n),
    name: `Shelf ${pad(n)}`,
    type: 'selection',
    order: n,
    itemIds: [MILK],
  })),
  recipes: range.map((n) => ({
    id: recipeId(n),
    name: `Recipe ${pad(n)}`,
    items: [{ itemId: MILK, defaultAmount: 1 }],
  })),
}

async function seedFixture(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<void> {
  if (baseURL === CLOUD_WEB_URL) {
    await seedCloudFixture(request, FIXTURE)
    return
  }
  await seedLocalFixture(page, FIXTURE)
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    // The only cleanup of each test (E2E speed plan, D7).
    await cleanupCloudData(request)
  }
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

const scrollTopOf = (scroller: Locator) =>
  scroller.evaluate((el) => el.scrollTop)

/**
 * Open `listUrl`, scroll its list to the bottom, open the last row, go back
 * with `goBack`, and check the list is where it was.
 */
async function scrollOpenAndGoBack(
  page: Page,
  listUrl: string,
  firstCard: RegExp,
  goBack: () => Promise<void>,
) {
  await page.goto(listUrl)
  const firstCardLocator = page.getByRole('button', { name: firstCard })
  await expect(firstCardLocator).toBeVisible()
  const scroller = firstCardLocator.locator(
    'xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " overflow-y-auto ")][1]',
  )

  // Wait until every row is in and the list is taller than its box
  await expect
    .poll(() => scroller.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(200)

  // When the person scrolls the list half way down. Not to the very bottom:
  // the bottom can move by a few pixels when the page around the list
  // changes (measured once: 761 on the way in, 724 on the way back), and a
  // clamped bottom would not tell a kept position from a lucky one.
  await scroller.evaluate((el) =>
    el.scrollTo({
      top: Math.round((el.scrollHeight - el.clientHeight) / 2),
      behavior: 'instant',
    }),
  )
  await expect.poll(() => scrollTopOf(scroller)).toBeGreaterThan(100)
  const before = await scrollTopOf(scroller)

  // And opens a row that is fully on screen, so the click does not scroll
  // the list itself
  const cards = scroller.locator('[role="button"]')
  const index = await scroller.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const rows = Array.from(el.querySelectorAll('[role="button"]'))
    return rows.findIndex((row) => {
      const r = row.getBoundingClientRect()
      return r.top >= box.top && r.bottom <= box.bottom
    })
  })
  expect(index).toBeGreaterThan(0)
  await cards.nth(index).click()
  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible()
  await expect(firstCardLocator).toHaveCount(0)

  // And goes back
  await goBack()

  // Then the list is where it was, not at the top
  await expect(firstCardLocator).toBeVisible()
  await expect.poll(() => scrollTopOf(scroller)).toBeGreaterThan(before - 30)
  expect(await scrollTopOf(scroller)).toBeLessThanOrEqual(before + 30)
}

test('user can go back from a shelf view to the shelf list on a phone at the same scroll position', async ({
  page,
  request,
  baseURL,
}) => {
  // Given 25 shelves on a phone screen
  await page.setViewportSize(PHONE)
  await seedFixture(page, request, baseURL)

  // When the person scrolls, opens a shelf and taps Go back
  // Then the shelf list keeps its position
  await scrollOpenAndGoBack(page, '/?groupBy=shelf', /^Shelf 01/, () =>
    page.getByRole('button', { name: 'Go back' }).click(),
  )
})

test('user can go back from a vendor view to the vendor list on a phone at the same scroll position', async ({
  page,
  request,
  baseURL,
}) => {
  // Given 25 vendors on a phone screen
  await page.setViewportSize(PHONE)
  await seedFixture(page, request, baseURL)

  // When the person scrolls, opens a vendor and taps Go back
  // Then the vendor list keeps its position
  await scrollOpenAndGoBack(page, '/?groupBy=vendor', /^Vendor 01/, () =>
    page.getByRole('button', { name: 'Go back' }).click(),
  )
})

test('user can go back from a recipe view to the recipe list on a desktop at the same scroll position', async ({
  page,
  request,
  baseURL,
}) => {
  // Given 25 recipes on a desktop screen
  await page.setViewportSize(DESKTOP)
  await seedFixture(page, request, baseURL)

  // When the person scrolls, opens a recipe and clicks Go back
  // Then the recipe list keeps its position
  await scrollOpenAndGoBack(page, '/?groupBy=recipe', /^Recipe 01/, () =>
    page.getByRole('button', { name: 'Go back' }).click(),
  )
})

test('user can go back from a cart to the shopping list on a phone at the same scroll position', async ({
  page,
  request,
  baseURL,
}) => {
  // Given 25 vendor carts on a phone screen
  await page.setViewportSize(PHONE)
  await seedFixture(page, request, baseURL)

  // When the person scrolls, opens a cart and taps Go back
  // Then the shopping list keeps its position
  await scrollOpenAndGoBack(page, '/shopping', /^Vendor 01/, () =>
    page.getByRole('button', { name: 'Go back' }).click(),
  )
})

test('user can use the browser Back from a cart to the shopping list at the same scroll position', async ({
  page,
  request,
  baseURL,
}) => {
  // Given 25 vendor carts on a phone screen
  await page.setViewportSize(PHONE)
  await seedFixture(page, request, baseURL)

  // When the person scrolls, opens a cart and uses the browser Back (the
  // phone back gesture does the same)
  // Then the shopping list keeps its position
  await scrollOpenAndGoBack(page, '/shopping', /^Vendor 01/, async () => {
    await page.goBack()
  })
})
