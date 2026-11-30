import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { CLOUD_WEB_URL, LOCAL_WEB_URL } from '../constants'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { PantryPage } from '../pages/PantryPage'
import { SettingsPage } from '../pages/SettingsPage'

// Catalog names in two languages, PR 4 (web display), task D.6 of
// docs/features/items/2026-11-29-catalog-name-i18n-plan.md.
//
// RUNS IN BOTH PROJECTS (local and cloud), except test 4, which is local
// only. Not in `NEON_SPECS`: one seed and reads, no lock, race or socket.
//
// What lets each test fail:
// - Test 1: Milk's mirror `name` is "Milk" in both modes (the server writes
//   the EN name first). A screen that showed the mirror would show "Milk" in
//   the TW app too.
// - Test 2: the search is for the TW name, in an EN app, and the mirror is
//   the EN name. A search on the mirror alone finds nothing.
// - Test 3: a name in one language only. A screen that showed
//   `names[appLanguage]` with no fallback would show an empty heading.
// - Test 4: the item row has no `names` at all, only `name: '牛奶'`. Only the
//   Dexie v23 upgrade (the template fill) gives it the EN name "Milk".

const HOME = 'HOME'
const MILK = 'aaaaaaaa-c47a-0000-0000-000000000001'
const BREAD = 'aaaaaaaa-c47a-0000-0000-000000000002'
const SOY = 'aaaaaaaa-c47a-0000-0000-000000000003'
const RICE = 'aaaaaaaa-c47a-0000-0000-000000000004'

const FIXTURE: Fixture = {
  locations: [{ key: HOME, name: 'My Home', isDefault: true }],
  vendors: [],
  items: [
    { id: MILK, name: 'Milk', names: { en: 'Milk', tw: '牛奶' } },
    { id: BREAD, name: 'Bread', names: { en: 'Bread', tw: '麵包' } },
    // One language each
    { id: SOY, name: '豆漿', names: { tw: '豆漿' } },
    { id: RICE, name: 'Rice', names: { en: 'Rice' } },
  ],
  stocks: [MILK, BREAD, SOY, RICE].map((itemId) => ({
    itemId,
    location: HOME,
    packedQuantity: 1,
    targetQuantity: 2,
    refillThreshold: 1,
    isActive: true,
  })),
  shelves: [],
  recipes: [],
}

async function seedFixture(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  if (baseURL === CLOUD_WEB_URL) return seedCloudFixture(request, FIXTURE)
  return seedLocalFixture(page, FIXTURE)
}

/** The item card heading (`ItemCard`, an `h3`) with this exact name. */
function cardHeading(page: Page, name: string) {
  return page.getByRole('main').getByRole('heading', {
    name,
    exact: true,
    level: 3,
  })
}

/** Open the 👤 view of the sidebar and choose a language in its select. */
async function chooseLanguage(
  page: Page,
  sidebar: Locator,
  label: string,
  option: string,
) {
  // LanguageCard's select: aria-label={t('settings.language.label')}
  await sidebar.getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: option }).click()
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    // The only cleanup of each test (E2E speed plan, decision D7)
    await cleanupCloudData(request)
  }
})

test.afterEach(async ({ page, baseURL }) => {
  if (baseURL === CLOUD_WEB_URL) return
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

test('user sees catalog names in the app language', async ({
  page,
  request,
  baseURL,
}) => {
  // Given Milk, named { en: 'Milk', tw: '牛奶' }, in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedFixture(page, request, baseURL)
  const sidebar = await new SettingsPage(page).openUserSidebar()
  await expect(cardHeading(page, 'Milk')).toBeVisible()

  // When the user switches the app to Taiwanese Mandarin
  await chooseLanguage(page, sidebar, 'Language', 'Taiwanese Mandarin')

  // Then the card shows the TW name
  await expect(cardHeading(page, '牛奶')).toBeVisible()
  await expect(cardHeading(page, 'Milk')).toHaveCount(0)

  // When the user switches back to English
  await chooseLanguage(page, sidebar, '語言', 'English')

  // Then the card shows the EN name again
  await expect(cardHeading(page, 'Milk')).toBeVisible()
  await expect(cardHeading(page, '牛奶')).toHaveCount(0)
})

test('user can find an item by its other name', async ({
  page,
  request,
  baseURL,
}) => {
  // Given an English app, and Milk whose mirror name is "Milk"
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(cardHeading(page, 'Bread')).toBeVisible()

  // When the user searches for its TW name
  await pantry.gotoWithSearch({ q: '牛奶' })

  // Then Milk is listed, by its EN name, and Bread is not
  await expect(cardHeading(page, 'Milk')).toBeVisible()
  await expect(cardHeading(page, 'Bread')).toHaveCount(0)
})

test('user sees a name with one language in both apps', async ({
  page,
  request,
  baseURL,
}) => {
  // Given 豆漿 (TW only) and Rice (EN only), in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedFixture(page, request, baseURL)
  const sidebar = await new SettingsPage(page).openUserSidebar()

  // Then both show their one name
  await expect(cardHeading(page, '豆漿')).toBeVisible()
  await expect(cardHeading(page, 'Rice')).toBeVisible()

  // When the user switches the app to Taiwanese Mandarin
  await chooseLanguage(page, sidebar, 'Language', 'Taiwanese Mandarin')

  // Then both still show their one name (Milk shows 牛奶, so the switch
  // has happened)
  await expect(cardHeading(page, '牛奶')).toBeVisible()
  await expect(cardHeading(page, '豆漿')).toBeVisible()
  await expect(cardHeading(page, 'Rice')).toBeVisible()
})

test('user keeps their names after the update', async ({ page, baseURL }) => {
  test.skip(
    baseURL !== LOCAL_WEB_URL,
    'Local only: it builds a Dexie version 22 database in IndexedDB',
  )
  // Given a version-22 database (native version 220, Dexie's version × 10),
  // built with native IndexedDB before the app opens it, holding one item
  // "牛奶" with no names map, stocked at the default location
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
    if (localStorage.getItem('e2e-v22-built') === 'true') return
    localStorage.setItem('e2e-v22-built', 'true')
    // The version-22 stores (apps/web/src/db/index.ts). Each entry is the
    // primary key `id` plus its indexes; `&` marks a unique index.
    const stores: Record<string, string[]> = {
      items: ['name', 'createdAt', 'updatedAt'],
      itemStocks: ['itemId', 'locationId', '[itemId+locationId]', 'updatedAt'],
      tags: ['typeId', 'parentId', 'createdAt'],
      tagTypes: ['name'],
      inventoryLogs: ['itemId', 'locationId', 'occurredAt', 'createdAt'],
      shoppingCarts: [],
      cartItems: ['cartId', 'itemId', '&[cartId+itemId]'],
      vendors: ['name'],
      recipes: ['name', 'lastCookedAt'],
      shelves: ['name', 'type', 'order'],
      locations: ['order', 'name'],
    }
    const now = new Date('2026-11-01T00:00:00.000Z')
    const request = indexedDB.open('Player1Inventory', 220)
    request.onupgradeneeded = () => {
      const idb = request.result
      const tx = request.transaction
      if (!tx) return
      for (const [store, indexes] of Object.entries(stores)) {
        const os = idb.createObjectStore(store, { keyPath: 'id' })
        for (const raw of indexes) {
          const unique = raw.startsWith('&')
          const name = unique ? raw.slice(1) : raw
          const keyPath = name.startsWith('[')
            ? name.slice(1, -1).split('+')
            : name
          os.createIndex(name, keyPath, { unique })
        }
      }
      tx.objectStore('locations').put({
        id: 'local',
        name: 'Home',
        order: 0,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      })
      tx.objectStore('items').put({
        id: 'niunai',
        name: '牛奶',
        tagIds: [],
        vendorIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: true,
        createdAt: now,
        updatedAt: now,
      })
      tx.objectStore('itemStocks').put({
        id: 'stock-niunai',
        itemId: 'niunai',
        locationId: 'local',
        packedQuantity: 1,
        unpackedQuantity: 0,
        targetQuantity: 2,
        refillThreshold: 1,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
    }
    // Close at once, so the app's own open (version 230) can upgrade it
    request.onsuccess = () => request.result.close()
  })

  // When the app opens it (Dexie runs the version 23 upgrade)
  await new PantryPage(page).navigateTo()

  // Then the English app shows the EN name the template fill gave it
  await expect(cardHeading(page, 'Milk')).toBeVisible()
  // And the database is at version 23 or later, with both names
  const stored = await page.evaluate(
    () =>
      new Promise<{ version: number; names: unknown }>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const idb = req.result
          const get = idb
            .transaction('items')
            .objectStore('items')
            .get('niunai')
          get.onsuccess = () => {
            resolve({ version: idb.version, names: get.result?.names })
            idb.close()
          }
          get.onerror = () => reject(get.error)
        }
      }),
  )
  expect(stored.version).toBeGreaterThanOrEqual(230)
  expect(stored.names).toEqual({ tw: '牛奶', en: 'Milk' })
})
