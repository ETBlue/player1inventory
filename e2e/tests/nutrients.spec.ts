import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { readRows } from '../helpers/locationSeed'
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
