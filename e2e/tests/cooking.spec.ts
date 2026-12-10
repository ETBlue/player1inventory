import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { ensureCloudHomeLocation } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { readHeaderRows } from '../helpers/headerRows'
import { splitInlineStock } from '../helpers/locationSeed'
import { CookingPage } from '../pages/CookingPage'
import { ItemPage } from '../pages/ItemPage'
import { PantryPage } from '../pages/PantryPage'
import { makeGql } from '../utils/cloud'

// Seed items and a recipe for the cooking test.
// Local mode: seeds directly into IndexedDB (avoids 10-15 UI steps).
// Cloud mode: seeds via GraphQL API (IndexedDB is irrelevant, data lives in Postgres).
async function seedDatabase(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<{ flourId: string; eggsId: string; recipeId: string }> {
  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: create items and recipe via GraphQL API
    const gql = makeGql(request)

    // Make the household's first location ("Home") exist before the stock
    // writes below, and get its id. The `locations` query runs first sign-in.
    //
    // This started as a workaround for a server bug (issue #287):
    // `mirrorStockToDefaultLocation` ended in `if (!locationId) return`, so a
    // stock write that arrived before the user's first `locations` query was
    // dropped in silence and the Stock tab showed 0. Every stock write now
    // names its location, so this call is no longer what makes the test pass.
    // It stays because the writes below need a location id, and a seed that
    // guarantees its own preconditions does not depend on server behaviour.
    const home = await ensureCloudHomeLocation(request)

    // The opening quantities go to `upsertItemStock`, which NAMES its location.
    //
    // They used to ride inline on `updateItem`, and that worked only because of
    // a server-side bridge: `updateItem` mirrored the five per-location state
    // fields onto the caller's DEFAULT location's `ItemStock` row. Cloud
    // locations PR 3 deleted that mirror and PR 5 removed the five from
    // `UpdateItemInput` entirely, so the old seed now fails validation
    // (`Field "packedQuantity" is not defined by type "UpdateItemInput". Did
    // you mean "packageUnit"?`) AND, even if it did not, would write no stock
    // row at all — leaving both items stocked nowhere and the cooking page
    // empty. Two steps per item, the same two `useCreateItem`'s cloud branch
    // takes (apps/web/src/hooks/useItems.ts).
    const stockAt = async (itemId: string, packedQuantity: number) => {
      await gql(
        `mutation Upsert($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
          upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
        }`,
        { itemId, locationId: home.id, input: { packedQuantity } },
      )
    }

    const { createItem: flour } = await gql<{ createItem: { id: string } }>(
      'mutation CreateItem($name: String!) { createItem(input: { name: $name }) { id } }',
      { name: 'Flour' },
    )
    await stockAt(flour.id, 10)

    const { createItem: eggs } = await gql<{ createItem: { id: string } }>(
      'mutation CreateItem($name: String!) { createItem(input: { name: $name }) { id } }',
      { name: 'Eggs' },
    )
    await stockAt(eggs.id, 12)

    const { createRecipe: recipe } = await gql<{
      createRecipe: { id: string }
    }>(
      `mutation CreateRecipe($name: String!, $items: [RecipeItemInput!]) {
        createRecipe(name: $name, items: $items) { id }
      }`,
      {
        name: 'Pancakes',
        items: [
          { itemId: flour.id, defaultAmount: 2 },
          { itemId: eggs.id, defaultAmount: 3 },
        ],
      },
    )

    return { flourId: flour.id, eggsId: eggs.id, recipeId: recipe.id }
  }

  // Local: seed directly into IndexedDB
  await page.goto('/')

  const flourId = crypto.randomUUID()
  const eggsId = crypto.randomUUID()
  const recipeId = crypto.randomUUID()
  const now = new Date().toISOString()

  await page.evaluate(
    async ({ flourId, eggsId, recipeId, now }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })

      // Resolve on transaction COMMIT, not on request success — see the same
      // helper in item-logs.spec.ts for why. Request success fires with the
      // transaction still open, so the following navigation can abort it and
      // silently discard the seeded rows.
      const put = (storeName: string, record: object) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(storeName, 'readwrite')
          tx.objectStore(storeName).put(record)
          tx.oncomplete = () => resolve()
          tx.onerror = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction failed for "${storeName}"`),
            )
          tx.onabort = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction aborted for "${storeName}"`),
            )
        })

      await put('items', {
        id: flourId,
        name: 'Flour',
        tagIds: [],
        vendorIds: [],
        targetUnit: 'package',
        targetQuantity: 0,
        refillThreshold: 0,
        packedQuantity: 10,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: new Date(now),
        updatedAt: new Date(now),
      })

      await put('items', {
        id: eggsId,
        name: 'Eggs',
        tagIds: [],
        vendorIds: [],
        targetUnit: 'package',
        targetQuantity: 0,
        refillThreshold: 0,
        packedQuantity: 12,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: new Date(now),
        updatedAt: new Date(now),
      })

      await put('recipes', {
        id: recipeId,
        name: 'Pancakes',
        items: [
          { itemId: flourId, defaultAmount: 2 },
          { itemId: eggsId, defaultAmount: 3 },
        ],
        createdAt: new Date(now),
        updatedAt: new Date(now),
      })
    },
    { flourId, eggsId, recipeId, now },
  )

  // Location PR D: split the inline stock fields into the itemStocks store so the
  // app (which reads stock per location) sees the seeded quantities.
  await splitInlineStock(page)

  return { flourId, eggsId, recipeId }
}

test.beforeEach(async ({ page, request, baseURL }) => {
  // Prevent empty-data redirect to /onboarding so tests can navigate freely.
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    await cleanupCloudData(request)
  }
})

test.afterEach(async ({ page, baseURL }) => {
  // Cloud mode: nothing to clean here. Each test cleans up in its own
  // beforeEach (E2E speed plan, decision D7).
  if (baseURL !== CLOUD_WEB_URL) {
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
  }
})

test('user can cook a recipe with partial items and multiple servings', async ({
  page,
  request,
  baseURL,
}) => {
  const cooking = new CookingPage(page)
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given: items "Flour" (qty 10) and "Eggs" (qty 12) exist, linked in "Pancakes" recipe
  await seedDatabase(page, request, baseURL)

  // When: navigate to cooking page
  await cooking.navigateTo()

  // And: check "Pancakes" recipe (both items checked by default since defaultAmount > 0)
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toBeVisible()
  await cooking.checkRecipe('Pancakes')

  // And: expand the recipe to see items
  await cooking.expandRecipe('Pancakes')

  // And: uncheck "Eggs" (leave only Flour checked)
  await expect(page.getByLabel('Remove Eggs')).toBeVisible()
  await cooking.uncheckItem('Eggs')

  // And: increase servings from 1 to 2
  await cooking.increaseServings()

  // And: click Done and confirm
  await cooking.clickDone()
  await cooking.confirmDone()

  // Then: navigate to pantry and verify Flour quantity reduced by 2 servings × 2 defaultAmount = 4
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Flour')).toBeVisible()
  await pantry.getItemCard('Flour').click()
  // Packed quantity now lives on the Stock tab (/items/$id/stock) after the item-detail refactor
  await item.navigateToStockTab()
  await expect(item.getPackedQuantityInput()).toHaveValue('6')

  // And: navigate back to pantry and verify Eggs quantity unchanged (was unchecked)
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Eggs')).toBeVisible()
  await pantry.getItemCard('Eggs').click()
  await item.navigateToStockTab()
  await expect(item.getPackedQuantityInput()).toHaveValue('12')
})

test('user sees Cancel and Done as named icons on a phone', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'local mode only: the layout is the same in both modes',
  )
  // Given a checked recipe on a phone (390 px), so both top bar buttons show
  const cooking = new CookingPage(page)
  await seedDatabase(page, request, baseURL)
  await page.setViewportSize({ width: 390, height: 844 })
  await cooking.navigateTo()
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toBeVisible()
  await cooking.checkRecipe('Pancakes')

  // Then each is a 32px icon with its name, and its text is not shown (the
  // top bar rule, design guide › Button)
  for (const name of ['Cancel', 'Done']) {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeVisible()
    await expect(button.locator('svg')).toBeVisible()
    await expect(button.locator('span')).toBeHidden()
    // No text is painted (innerText skips display: none)
    expect(
      await button.evaluate((b) => (b as HTMLElement).innerText.trim()),
    ).toBe('')
    expect((await button.boundingBox())?.width).toBe(32)
  }

  // When the screen is a desktop, the text shows
  await page.setViewportSize({ width: 1280, height: 844 })
  for (const name of ['Cancel', 'Done']) {
    await expect(
      page.getByRole('button', { name, exact: true }).locator('span'),
    ).toHaveText(name)
  }
})

test('user can type a recipe search, and Back leaves Cooking in one press', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the Pantry, then Cooking with the search row open (design guide,
  // Patterns › Search: a search in the URL replaces the history entry)
  const cooking = new CookingPage(page)
  await seedDatabase(page, request, baseURL)
  await page.goto('/')
  await cooking.navigateTo()
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toBeVisible()
  await page.getByRole('button', { name: 'Toggle search' }).click()

  // When the person types three letters, one key at a time
  await page
    .getByRole('textbox', { name: 'Search recipes or items...' })
    .pressSequentially('pan')
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('pan')

  // Then one Back goes to the Pantry, not to "pa"
  await page.goBack()
  await expect.poll(() => new URL(page.url()).pathname).toBe('/')
})

test('user sees a full-width search marked in the recipe name', async ({
  page,
  request,
  baseURL,
}) => {
  // Given Cooking with the search row open (design guide, Patterns › Search:
  // width and spaces at the ends do not count, for the mark too)
  const cooking = new CookingPage(page)
  await seedDatabase(page, request, baseURL)
  await page.goto('/')
  await cooking.navigateTo()
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toBeVisible()
  await page.getByRole('button', { name: 'Toggle search' }).click()

  // When the person types a full-width query with a space at the end
  await page
    .getByRole('textbox', { name: 'Search recipes or items...' })
    .fill('ｐａｎ ')

  // Then the half-width "Pan" of the name is marked
  await expect(page.locator('mark')).toHaveText('Pan')
})

test('user sees what a recipe search found nothing for, and can clear it', async ({
  page,
  request,
  baseURL,
}) => {
  // Given Cooking with the search row open
  const cooking = new CookingPage(page)
  await seedDatabase(page, request, baseURL)
  await page.goto('/')
  await cooking.navigateTo()
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toBeVisible()
  await page.getByRole('button', { name: 'Toggle search' }).click()
  const search = page.getByRole('textbox', {
    name: 'Search recipes or items...',
  })

  // When the person searches for a name no recipe or item has
  await search.fill('pizza')

  // Then the page names the search that found nothing
  await expect(page.getByText('Nothing matches “pizza”')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toHaveCount(0)

  // When they press Clear the search
  await page.getByRole('button', { name: 'Clear the search' }).click()

  // Then the recipe is back, the field is empty and has the focus
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toBeVisible()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
})

test('user sees one line above the recipe search row, and never two lines together', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'local mode only: the header markup is the same in both modes',
  )
  // Given the cooking page with the search row open (toolbar line gaps
  // follow-up, docs/features/items/2026-12-05-toolbar-subrow-lines-design.md)
  const cooking = new CookingPage(page)
  await seedDatabase(page, request, baseURL)
  await cooking.navigateTo()
  await expect(page.getByRole('checkbox', { name: 'Pancakes' })).toBeVisible()
  await page.getByRole('button', { name: 'Toggle search' }).click()
  const input = page.getByPlaceholder('Search recipes or items...')
  await expect(input).toBeVisible()

  // When the header's rows are read from the page, as painted
  const rows = await readHeaderRows(
    input.locator('xpath=ancestor::div[contains(@class, "px-3")][1]'),
  )

  // Then: row 1 (its own 2px line), row 2, ONE 1px line, the search row with
  // no line of its own, and the header's 1px line. No two lines touch
  expect(rows).toHaveLength(5)
  expect(rows[0]?.borderBottom).toBe('2px')
  expect(rows[1]?.buttons).toContain('Toggle search')
  expect(rows[2]?.line).toBe(true)
  expect(rows[3]?.placeholder).toBe('Search recipes or items...')
  expect(rows[3]?.borderBottom).toBe('0px')
  expect(rows[4]?.line).toBe(true)
  rows.forEach((row, i) => {
    if (row.line) expect(rows[i + 1]?.line ?? false).toBe(false)
  })
})
