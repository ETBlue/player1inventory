import { expect, type Page, test } from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { ensureCloudHomeLocation } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { readRows } from '../helpers/locationSeed'
import { readStocksForItem } from '../helpers/stockReadback'
import { OnboardingPage } from '../pages/OnboardingPage'
import { makeGql } from '../utils/cloud'

// Onboarding (catalog templates plan PR T2, task T2.4; issue #347).
//
// RUNS IN BOTH PROJECTS since T2. Until then it ran in `local` only: the
// onboarding hook wrote Dexie in both modes, so in `cloud` it would have
// passed while reaching no resolver. Since T2 onboarding runs "Add from
// template", which writes through the bulk imports in cloud. So every write
// here is read back from the BACKEND (IndexedDB in local, GraphQL in cloud):
// a cloud run that wrote Dexie again would find no item on the server.

// `names` too: in cloud the mirror `name` of a row with both names is the
// EN one (`mirrorName`), so a TW onboarding's 牛奶 has `name: 'Milk'`
type ItemRow = {
  id: string
  name: string
  names?: { lang: string; value: string }[] | Record<string, string>
}

/** True when the row has `text` as its mirror or as any of its names */
function hasName(row: ItemRow, text: string): boolean {
  if (row.name === text) return true
  const names = row.names ?? []
  const values = Array.isArray(names)
    ? names.map((pair) => pair.value)
    : Object.values(names)
  return values.includes(text)
}

/** The items the backend holds, in either mode */
async function readItems(
  page: Page,
  request: Parameters<typeof makeGql>[0],
  baseURL: string | undefined,
): Promise<ItemRow[]> {
  if (baseURL === CLOUD_WEB_URL) {
    const { items } = await makeGql(request)<{ items: ItemRow[] }>(
      'query { items { id name names { lang value } } }',
    )
    return items
  }
  return (await readRows(page, 'items')) as unknown as ItemRow[]
}

test.beforeEach(async ({ request, baseURL }) => {
  // Cloud mode: start from a clean account. The cleanup runs here only, not
  // in afterEach (E2E speed plan, decision D7).
  if (baseURL === CLOUD_WEB_URL) {
    await cleanupCloudData(request)
    // First sign-in through the API, so every test starts from the same
    // household with its "Home"
    await ensureCloudHomeLocation(request)
  }
})

test.afterEach(async ({ page, baseURL }) => {
  // Cloud mode: nothing to clean here. Each test cleans up in its own
  // beforeEach (E2E speed plan, decision D7).
  if (baseURL === CLOUD_WEB_URL) return
  // Local mode for onboarding tests: clear all object stores within the DB
  // WITHOUT deleting the database itself.
  //
  // Rationale: the standard teardown (indexedDB.deleteDatabase) causes Dexie to
  // recreate the database on next load and fire the `populate` event, which seeds
  // default tag-type and tag data. That seeded data makes isEmpty=false, so the
  // onboarding redirect never fires. By clearing stores but keeping the DB, the
  // next test starts with a truly empty database and the redirect fires correctly.
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    const DB_NAME = 'Player1Inventory'
    const STORE_NAMES = [
      'items',
      'tags',
      'tagTypes',
      'inventoryLogs',
      'shoppingCarts',
      'cartItems',
      'vendors',
      'recipes',
    ]
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(STORE_NAMES, 'readwrite')
        for (const storeName of STORE_NAMES) {
          try {
            tx.objectStore(storeName).clear()
          } catch {
            // Store may not exist in this schema version — skip
          }
        }
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
      }
      req.onerror = () => reject(req.error)
    })
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user sees onboarding when app data is empty', async ({ page }) => {
  // Given the app has no items, tags, or vendors (clean state)

  // When the user navigates to the root
  await page.goto('/')

  // Then the user is redirected to the onboarding page
  // Use waitForURL with timeout to handle the async redirect from useEffect
  await page.waitForURL('**/onboarding', { timeout: 10000 })

  // And the app name heading is visible
  await expect(
    page.getByRole('heading', { name: 'Player 1 Inventory' }),
  ).toBeVisible()
})

test('user can start from scratch and land on pantry page', async ({
  page,
}) => {
  const onboarding = new OnboardingPage(page)

  // Given the user is on the onboarding page
  await onboarding.navigateTo()
  await onboarding.waitForWelcomeScreen()

  // When the user clicks "Start from scratch"
  await onboarding.clickStartFromScratch()

  // Then the user is navigated directly to the pantry page
  // (no progress step — onboarding-dismissed flag is set and navigate({ to: '/' }) is called)
  await expect(page).toHaveURL('/')
})

test('user can select template items and complete onboarding', async ({
  page,
  request,
  baseURL,
}) => {
  const onboarding = new OnboardingPage(page)

  // Given the user is on the onboarding page
  await onboarding.navigateTo()
  await onboarding.waitForWelcomeScreen()

  // When the user chooses the template path
  await onboarding.clickChooseTemplate()

  // Then the template overview is shown
  await expect(
    page.getByRole('heading', { name: 'Build your pantry' }),
  ).toBeVisible()

  // When the user opens the items browser
  await page.getByRole('button', { name: /^\d+ items/i }).click()
  await page.waitForLoadState('networkidle')

  // And selects a few items
  // TemplateItemRow checkboxes use aria-label "Add <item name>"
  // (src/components/onboarding/TemplateItemsBrowser/TemplateItemRow.tsx)
  const addButtons = page.getByRole('checkbox', { name: /^Add /i })
  const first = addButtons.first()
  await first.check()

  // When the user goes back to the template overview
  await onboarding.clickBackFromBrowser()

  // And confirms
  await onboarding.clickConfirm()

  // Then the user is automatically redirected to the pantry
  // (no "Get started" step — onboarding auto-navigates on import success)
  await onboarding.waitForPantryPage()
  await expect(page).toHaveURL('/')

  // And the backend holds exactly one item, stocked at the active location
  // (the stock box is on by default in onboarding, design 7.3.1)
  await expect
    .poll(async () => (await readItems(page, request, baseURL)).length)
    .toBe(1)
  const [item] = await readItems(page, request, baseURL)
  const stocks = await readStocksForItem(page, request, baseURL, item?.id ?? '')
  expect(stocks).toHaveLength(1)
  expect(stocks[0]?.packedQuantity).toBe(0)
})

test('user gets units and amounts from a template item', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the user is on the onboarding page and picks Taiwanese Mandarin
  // The language buttons (src/components/onboarding/OnboardingWelcome/OnboardingWelcome.tsx)
  // use t('settings.language.languages.tw') = "Taiwanese Mandarin" in English.
  const onboarding = new OnboardingPage(page)
  await onboarding.navigateTo()
  await onboarding.waitForWelcomeScreen()
  await page.getByRole('button', { name: 'Taiwanese Mandarin' }).click()

  // When the user chooses the template path and opens the items browser
  // t('onboarding.welcome.chooseTemplate') = "從模版匯入常見品項..."
  await page.getByRole('button', { name: '從模版匯入常見品項...' }).click()
  // The overview button shows the item count and t('onboarding.templateOverview.items')
  // = "個品項" (src/components/onboarding/TemplateOverview/TemplateOverview.tsx)
  await page.getByRole('button', { name: /^\d+ 個品項/ }).click()

  // And selects 牛奶 (the template row "milk": bottle, ml, 936 ml per bottle)
  // TemplateItemRow checkboxes use aria-label "Add <item name>"
  // (src/components/onboarding/TemplateItemsBrowser/TemplateItemRow.tsx)
  await page.getByRole('checkbox', { name: '加入 牛奶', exact: true }).check()

  // And goes back and confirms
  // t('onboarding.templateOverview.back') = "返回", .confirm = "確認"
  await page.getByRole('button', { name: '返回', exact: true }).click()
  await page.getByRole('button', { name: '確認', exact: true }).click()
  await onboarding.waitForPantryPage()

  // When the user opens the item's Info tab (the id read from the backend)
  await expect
    .poll(async () =>
      (await readItems(page, request, baseURL)).some((row) =>
        hasName(row, '牛奶'),
      ),
    )
    .toBe(true)
  const itemId =
    (await readItems(page, request, baseURL)).find((row) =>
      hasName(row, '牛奶'),
    )?.id ?? ''
  await page.goto(`/items/${itemId}`)

  // Then the units and the amount come from the template, in TW Mandarin
  // (src/components/item/ItemForm/ItemForm.tsx: #packageUnit, #measurementUnit,
  // #amountPerPackage)
  await expect(page.locator('#packageUnit')).toHaveValue('瓶')
  await expect(page.locator('#measurementUnit')).toHaveValue('毫升')
  await expect(page.locator('#amountPerPackage')).toHaveValue('936')
})
