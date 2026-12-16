import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import { ItemPage } from '../pages/ItemPage'
import { NutrientDetailPage } from '../pages/settings/NutrientDetailPage'
import { makeGql } from '../utils/cloud'

// Settings › Nutrients (catalog templates plan PR N3, design 10.2.3 and
// 10.9). RUNS IN BOTH PROJECTS: in cloud the household version goes
// through `setReferenceOverride` and `restoreReference` to real SQL.
// Every write is read back from the BACKEND (IndexedDB `referenceOverrides`
// in local, the `nutrients` query in cloud), never from the page.

/** The origin of the calcium nutrient, read from the backend. */
async function calciumOrigin(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string> {
  if (baseURL === CLOUD_WEB_URL) {
    const { nutrients } = await makeGql(request)<{
      nutrients: { ref: string; origin: string }[]
    }>('query { nutrients { ref origin } }')
    return nutrients.find((n) => n.ref === 'b:calcium')?.origin ?? 'missing'
  }
  const rows = await readRows(page, 'referenceOverrides')
  return rows.some((r) => r.kind === 'nutrient' && r.key === 'calcium')
    ? 'household'
    : 'builtIn'
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
    localStorage.setItem('i18n-language', 'en')
  })
  if (baseURL === CLOUD_WEB_URL) await cleanupCloudData(request)
})

test.afterEach(async ({ page, baseURL }) => {
  if (baseURL === CLOUD_WEB_URL) return
  await page.goto('/')
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    await Promise.all(
      dbs.map(
        ({ name }) =>
          new Promise<void>((resolve) => {
            if (!name) return resolve()
            const req = indexedDB.deleteDatabase(name)
            req.onsuccess = () => resolve()
            req.onerror = () => resolve()
            req.onblocked = () => resolve()
          }),
      ),
    )
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can make a household version of a built-in nutrient and restore the built-in value', async ({
  page,
  request,
  baseURL,
}) => {
  const nutrient = new NutrientDetailPage(page)

  // Given the built-in calcium nutrient
  await nutrient.navigateTo('b:calcium')
  await expect(nutrient.makeVersionButton()).toBeVisible()
  expect(await calciumOrigin(page, request, baseURL)).toBe('builtIn')

  // When the user makes a household version with its own description
  await nutrient.makeVersionButton().click()
  await nutrient.fillDescription('We follow the advice of our dietitian.')
  await nutrient.save()

  // Then the backend holds a household version, and the page compares
  await expect(nutrient.householdVersionRegion()).toContainText(
    'We follow the advice of our dietitian.',
  )
  await expect
    .poll(() => calciumOrigin(page, request, baseURL))
    .toBe('household')

  // When the user restores the built-in value
  await nutrient.restoreBuiltIn()

  // Then the version is gone in the backend, and the page is built in again
  await expect(nutrient.makeVersionButton()).toBeVisible()
  await expect.poll(() => calciumOrigin(page, request, baseURL)).toBe('builtIn')
})

// The item Nutrients tab (plan PR N3b, task N3.2, design 10.10). The
// template's "Brown Rice" suggests fibre (3.6 g) and protein (7.54 g) per
// 100 g. Accept and Decline change the screen; Save writes the whole list in
// one `setItemNutrients` call, declined rows included.
const RICE = 'item-brown-rice'
const RICE_FIXTURE: Fixture = {
  locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
  vendors: [],
  tagTypes: [],
  tags: [],
  items: [{ id: RICE, name: 'Brown Rice' }],
  stocks: [{ itemId: RICE, location: 'HOME' }],
  shelves: [],
  recipes: [],
}

/** The rice's nutrient rows, read from the backend, sorted by ref. */
async function riceNutrients(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string[][]> {
  let rows: { nutrientRef: string; level: string; amount?: number | null }[]
  if (baseURL === CLOUD_WEB_URL) {
    const { items } = await makeGql(request)<{
      items: {
        id: string
        nutrients: {
          nutrientRef: string
          level: string
          amount: number | null
        }[]
      }[]
    }>('query { items { id nutrients { nutrientRef level amount } } }')
    rows = items.find((item) => item.id === RICE)?.nutrients ?? []
  } else {
    rows = (await readRows(page, 'itemNutrients')).filter(
      (r) => r.itemId === RICE,
    ) as unknown as typeof rows
  }
  return rows
    .map((r) => [r.nutrientRef, r.level, String(r.amount ?? '')])
    .sort((a, b) => (a[0] ?? '').localeCompare(b[0] ?? ''))
}

test('user can accept and decline template suggestions on the item Nutrients tab', async ({
  page,
  request,
  baseURL,
}) => {
  // Given brown rice, with no nutrients
  if (baseURL === CLOUD_WEB_URL) await seedCloudFixture(request, RICE_FIXTURE)
  else await seedLocalFixture(page, RICE_FIXTURE)
  const item = new ItemPage(page)
  await page.goto(`/items/${RICE}/nutrients`)
  await expect(item.getNutrientSuggestionsHeading()).toBeVisible()

  // When the user accepts fibre, declines protein and saves
  await item.getNutrientSuggestionButton('Accept', 'Dietary fibre').click()
  await item.getNutrientSuggestionButton('Decline', 'Protein').click()
  await item.saveRelations()

  // Then the backend holds both rows: fibre with its amount, protein declined
  await expect
    .poll(() => riceNutrients(page, request, baseURL))
    .toEqual([
      ['b:dietary-fibre', 'contains', '3.6'],
      ['b:protein', 'declined', '7.54'],
    ])

  // When the user opens the tab again, nothing is suggested, and protein is
  // in the folded Declined list
  await page.reload()
  await expect(item.getDeclinedFold(1)).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(item.getNutrientSuggestionsHeading()).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Effects (derived)' }),
  ).toBeVisible()
  await expect(page.getByText('Blood lipids')).toBeVisible()
})
