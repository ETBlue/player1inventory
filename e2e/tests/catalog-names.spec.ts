import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, LOCAL_WEB_URL } from '../constants'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import { readStockAt, readStocksForItem } from '../helpers/stockReadback'
import { SEVERAL_ROUND_TRIPS_MS } from '../helpers/timeouts'
import { AddItemDialog } from '../pages/AddItemDialog'
import { ItemPage } from '../pages/ItemPage'
import { PantryPage } from '../pages/PantryPage'
import { SettingsPage } from '../pages/SettingsPage'
import { makeGql } from '../utils/cloud'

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
//
// The form tests (catalog names PR 5, task F.5) read every write back from
// the BACKEND (IndexedDB in local, GraphQL in cloud): a field shows typed or
// picked text before anything is saved.
// - Test 5: Tofu has an EN name only. Only a save that sends the fold's TW
//   name gives it one, and the TW app then shows 豆腐.
// - Tests 6 and 7: a pick sets BOTH names of the unit. A pick that set only
//   the app language would store `{ en: 'bottle' }`, and the field would
//   still read "bottle".
// - Test 8: the pick is saved through the unit switch (`applyUnitSwitch`),
//   a different write from a plain save. Flour is stocked at two locations
//   with different numbers, so both conversions are checked.
//
// The template tests (catalog names PR 6, task P.5; rewritten for the
// template fill form, task F.12) also read every write back from the
// backend. The household has no items and no tags.
// - Test 10: Add Item is filled from the Milk template in a TW app. Only a
//   create that sends the filled units, amount per package and consume
//   amount stores { en: 'bottle', tw: '瓶' }, { en: 'mL', tw: '毫升' }, 936
//   and 250 in mL. A plain create would store none of them. The two "new"
//   tags are turned off in their tag menus, so no tag is made.
// - Test 11: the two template tags are missing. Only Create with the "new"
//   tags on makes them, with both names, Drinks under a new Food &
//   Dining, and the item gets the two chosen tags (not the parent).
// - The Info tab test: an item saved as "milk" shows "Was: milk" and
//   "Was: 1 pack" after a pick, and Save stores the template values.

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
  const settings = new SettingsPage(page)
  const sidebar = await settings.openPreferencesSidebar()
  await expect(cardHeading(page, 'Milk')).toBeVisible()

  // When the user switches the app to Taiwanese Mandarin
  await settings.chooseLanguage(sidebar, '正體中文')

  // Then the card shows the TW name
  await expect(cardHeading(page, '牛奶')).toBeVisible()
  await expect(cardHeading(page, 'Milk')).toHaveCount(0)

  // When the user switches back to English
  await settings.chooseLanguage(sidebar, 'English')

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
  const settings = new SettingsPage(page)
  const sidebar = await settings.openPreferencesSidebar()

  // Then both show their one name
  await expect(cardHeading(page, '豆漿')).toBeVisible()
  await expect(cardHeading(page, 'Rice')).toBeVisible()

  // When the user switches the app to Taiwanese Mandarin
  await settings.chooseLanguage(sidebar, '正體中文')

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

// ─── The form (catalog names PR 5, task F.5) ─────────────────────────────────

const OFFICE = 'OFFICE'
const TOFU = 'aaaaaaaa-c47a-0000-0000-000000000011'
const JAM = 'aaaaaaaa-c47a-0000-0000-000000000012'
const FLOUR = 'aaaaaaaa-c47a-0000-0000-000000000013'

const FORM_FIXTURE: Fixture = {
  locations: [
    // Keep the default location first (e2e/CLAUDE.md, "Location order is
    // assigned differently in the two modes")
    { key: HOME, name: 'My Home', isDefault: true },
    { key: OFFICE, name: 'Office' },
  ],
  vendors: [],
  items: [
    { id: TOFU, name: 'Tofu', names: { en: 'Tofu' } },
    // No package unit: the app shows "pack"
    { id: JAM, name: 'Jam', names: { en: 'Jam', tw: '果醬' } },
    {
      id: FLOUR,
      name: 'Flour',
      names: { en: 'Flour', tw: '麵粉' },
      targetUnit: 'package',
      amountPerPackage: 500,
    },
  ],
  stocks: [
    { itemId: TOFU, location: HOME, packedQuantity: 1, targetQuantity: 2 },
    { itemId: JAM, location: HOME, packedQuantity: 2, targetQuantity: 4 },
    {
      itemId: FLOUR,
      location: HOME,
      packedQuantity: 1,
      targetQuantity: 2,
      refillThreshold: 1,
    },
    // A second location with other numbers: the unit switch converts each
    // location from its own row
    {
      itemId: FLOUR,
      location: OFFICE,
      packedQuantity: 1,
      targetQuantity: 6,
      refillThreshold: 3,
    },
  ],
  shelves: [],
  recipes: [],
}

type NameMap = { en?: string; tw?: string }
type StoredNames = {
  names: NameMap
  packageUnitNames: NameMap
  measurementUnitNames: NameMap
  targetUnit: string
}

const ITEM_NAMES = `query ($id: ID!) {
  item(id: $id) {
    targetUnit
    names { lang value }
    packageUnitNames { lang value }
    measurementUnitNames { lang value }
  }
}`

type Pairs = { lang: string; value: string }[]

const fromPairs = (pairs: Pairs): NameMap =>
  Object.fromEntries(pairs.map((p) => [p.lang, p.value]))

/** The item's three name maps, read from the backend of this project. */
async function readItemNames(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
): Promise<StoredNames | undefined> {
  if (baseURL === CLOUD_WEB_URL) {
    const { item } = await makeGql(request)<{
      item: {
        targetUnit: string
        names: Pairs
        packageUnitNames: Pairs
        measurementUnitNames: Pairs
      } | null
    }>(ITEM_NAMES, { id: itemId })
    if (!item) return undefined
    return {
      names: fromPairs(item.names),
      packageUnitNames: fromPairs(item.packageUnitNames),
      measurementUnitNames: fromPairs(item.measurementUnitNames),
      targetUnit: item.targetUnit,
    }
  }
  const row = (await readRows(page, 'items')).find((r) => r.id === itemId)
  if (!row) return undefined
  return {
    names: (row.names as NameMap | undefined) ?? {},
    packageUnitNames: (row.packageUnitNames as NameMap | undefined) ?? {},
    measurementUnitNames:
      (row.measurementUnitNames as NameMap | undefined) ?? {},
    targetUnit: row.targetUnit as string,
  }
}

async function seedForm(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<Record<string, string>> {
  if (baseURL === CLOUD_WEB_URL) return seedCloudFixture(request, FORM_FIXTURE)
  return seedLocalFixture(page, FORM_FIXTURE)
}

/**
 * The "Other languages" fold of one name field (`LocalizedNameField`, a
 * `<details>`). The Info tab has three folds, so it is found by the id of
 * the TW input inside it (`${id}-tw`).
 */
function foldOf(page: Page, fieldId: string): Locator {
  return page.locator('details').filter({ has: page.locator(`#${fieldId}-tw`) })
}

async function openFold(page: Page, fieldId: string) {
  const fold = foldOf(page, fieldId)
  await fold.locator('summary').click()
  await expect(fold).toHaveAttribute('open', '')
}

/** The unit list (`UnitSuggestions`, in the page flow under the field). */
function unitList(page: Page): Locator {
  return page.getByRole('listbox', { name: 'Suggested units' })
}

test('user can type a name in the other language', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Tofu, with an EN name only, in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedForm(page, request, baseURL)
  await page.goto(`/items/${TOFU}`)
  await expect(page.locator('#name')).toHaveValue('Tofu')

  // When the user opens "Other languages" under the name, types 豆腐 in the
  // Traditional Chinese field, and saves
  await openFold(page, 'name')
  // A combobox since catalog templates plan PR M2c: the empty TW name has a
  // template proposal (豆腐) in a dropdown. Typing works as before
  await page
    .getByRole('combobox', { name: 'Name (Traditional Chinese)', exact: true })
    .fill('豆腐')
  await new ItemPage(page).saveExisting()

  // Then the item stores both names
  await expect
    .poll(
      async () => (await readItemNames(page, request, baseURL, TOFU))?.names,
    )
    .toEqual({ en: 'Tofu', tw: '豆腐' })

  // And after the user switches the app to Taiwanese Mandarin, the pantry
  // card shows 豆腐
  const settings = new SettingsPage(page)
  const sidebar = await settings.openPreferencesSidebar()
  await expect(cardHeading(page, 'Tofu')).toBeVisible()
  await settings.chooseLanguage(sidebar, '正體中文')
  await expect(cardHeading(page, '豆腐')).toBeVisible()
  await expect(cardHeading(page, 'Tofu')).toHaveCount(0)
})

test('user can pick a unit from the list in the quick edit dialog', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Jam, with no package unit, in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedForm(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user opens Stock settings in the quick edit dialog and types
  // "bott" in Package Unit
  await pantry.clickQuickUpdate('Jam')
  await expect(pantry.getQuickUpdateDialog()).toBeVisible()
  await pantry.openQuickUpdateSettings()
  const field = pantry.getQuickUpdatePackageUnitInput()
  await field.fill('bott')

  // Then the list shows "bottle · 瓶" inside the open section (the open
  // accordion does not cut it off), and the user picks it
  await expect(field).toHaveAttribute('aria-expanded', 'true')
  await unitList(page).getByRole('option', { name: 'bottle · 瓶' }).click()
  await expect(unitList(page)).toHaveCount(0)
  await expect(field).toHaveValue('bottle')

  // When the user updates and applies the change
  await pantry.submitQuickUpdate()
  await expect(pantry.getSettingsConfirmDialog()).toBeVisible()
  await pantry.applySettingsChange()

  // Then the item stores the unit in both languages
  await expect
    .poll(
      async () =>
        (await readItemNames(page, request, baseURL, JAM))?.packageUnitNames,
    )
    .toEqual({ en: 'bottle', tw: '瓶' })
})

test('user can pick a unit from the list on the Info tab', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Jam, with no package unit, in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedForm(page, request, baseURL)
  await page.goto(`/items/${JAM}`)
  const field = page.locator('#packageUnit')
  await expect(field).toHaveValue('')

  // When the user types "box" in Package Unit and picks "box · 盒"
  await field.fill('box')
  await unitList(page).getByRole('option', { name: 'box · 盒' }).click()
  await expect(field).toHaveValue('box')
  // And the fold under the field shows the TW name before saving
  await expect(foldOf(page, 'packageUnit').locator('summary')).toContainText(
    '盒',
  )

  // And saves
  await new ItemPage(page).saveExisting()

  // Then the item stores the unit in both languages
  await expect
    .poll(
      async () =>
        (await readItemNames(page, request, baseURL, JAM))?.packageUnitNames,
    )
    .toEqual({ en: 'box', tw: '盒' })
})

test('user can pick a measurement unit and switch to it on the Info tab', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Flour, 500 per pack, tracked in packages, stocked at My Home
  // (target 2, refill 1) and at Office (target 6, refill 3)
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  const locationIds = await seedForm(page, request, baseURL)
  const home = locationIds[HOME] as string
  const office = locationIds[OFFICE] as string
  await page.goto(`/items/${FLOUR}`)

  // When the user tracks it in measurement, types 公克 in Measurement Unit
  // and picks "g · 公克"
  await page.getByRole('switch', { name: 'Track in measurement' }).click()
  const field = page.locator('#measurementUnit')
  await expect(field).toBeEnabled()
  await field.fill('公克')
  await unitList(page).getByRole('option', { name: 'g · 公克' }).click()
  await expect(field).toHaveValue('g')

  // And saves: the converted amounts dialog asks first
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const confirm = page.getByRole('alertdialog', {
    name: 'Update stock numbers?',
  })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: /update & save/i }).click()

  // Then the item tracks in grams, with the unit in both languages.
  // `applyUnitSwitch` makes about 17 queries one after another (the role
  // reads, two checks per location, the transaction, the closing read):
  // 4.3 s with each SQL query delayed by 250 ms, and more than 5 s on the
  // Neon test branch in a full run (issue #740). So the longer wait.
  await expect
    .poll(
      async () => {
        const stored = await readItemNames(page, request, baseURL, FLOUR)
        return [stored?.targetUnit, stored?.measurementUnitNames]
      },
      { timeout: SEVERAL_ROUND_TRIPS_MS },
    )
    .toEqual(['measurement', { en: 'g', tw: '公克' }])

  // And each location is converted from its own numbers (× 500)
  const numbers = async (locationId: string) => {
    const row = await readStockAt(page, request, baseURL, FLOUR, locationId)
    return [row?.targetQuantity, row?.refillThreshold]
  }
  await expect.poll(() => numbers(home)).toEqual([1000, 500])
  await expect.poll(() => numbers(office)).toEqual([3000, 1500])
})

test('user can view the name fold and the unit list without accessibility violations in cloud', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    baseURL !== CLOUD_WEB_URL,
    'Cloud only: a11y.spec.ts scans the same page in local and pwa',
  )
  // Given Jam's Info tab, in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedForm(page, request, baseURL)
  await page.goto(`/items/${JAM}`)
  await expect(page.locator('#name')).toHaveValue('Jam')

  // When the user opens the name's "Other languages" fold, then types "b"
  // in Package Unit, so the unit list is open
  await openFold(page, 'name')
  await page.locator('#packageUnit').fill('b')
  await expect(unitList(page)).toBeVisible()

  // Then the page, the open fold and the list (in a portal) pass axe
  await injectAxe(page)
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// ─── Template suggestions (catalog names PR 6, task P.5) ─────────────────────

const EMPTY_FIXTURE: Fixture = {
  locations: [{ key: HOME, name: 'My Home', isDefault: true }],
  vendors: [],
  items: [],
  stocks: [],
  shelves: [],
  recipes: [],
}

type StoredTemplateItem = {
  names: NameMap
  packageUnitNames: NameMap
  measurementUnitNames: NameMap
  amountPerPackage: number | null
  consumeAmount: number | null
  targetUnit: string
  tagIds: string[]
}

const ITEM_FROM_TEMPLATE = `query ($id: ID!) {
  item(id: $id) {
    targetUnit
    amountPerPackage
    consumeAmount
    tagIds
    names { lang value }
    packageUnitNames { lang value }
    measurementUnitNames { lang value }
  }
}`

/** The item's template fields, read from the backend of this project. */
async function readTemplateItem(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
): Promise<StoredTemplateItem | undefined> {
  if (baseURL === CLOUD_WEB_URL) {
    const { item } = await makeGql(request)<{
      item: {
        targetUnit: string
        amountPerPackage: number | null
        consumeAmount: number | null
        tagIds: string[]
        names: Pairs
        packageUnitNames: Pairs
        measurementUnitNames: Pairs
      } | null
    }>(ITEM_FROM_TEMPLATE, { id: itemId })
    if (!item) return undefined
    return {
      names: fromPairs(item.names),
      packageUnitNames: fromPairs(item.packageUnitNames),
      measurementUnitNames: fromPairs(item.measurementUnitNames),
      amountPerPackage: item.amountPerPackage,
      consumeAmount: item.consumeAmount,
      targetUnit: item.targetUnit,
      tagIds: item.tagIds,
    }
  }
  const row = (await readRows(page, 'items')).find((r) => r.id === itemId)
  if (!row) return undefined
  return {
    names: (row.names as NameMap | undefined) ?? {},
    packageUnitNames: (row.packageUnitNames as NameMap | undefined) ?? {},
    measurementUnitNames:
      (row.measurementUnitNames as NameMap | undefined) ?? {},
    amountPerPackage: (row.amountPerPackage as number | undefined) ?? null,
    consumeAmount: (row.consumeAmount as number | undefined) ?? null,
    targetUnit: row.targetUnit as string,
    tagIds: (row.tagIds as string[] | undefined) ?? [],
  }
}

type StoredTag = {
  id: string
  names: NameMap
  typeId: string
  parentId: string | null
}
type StoredTagType = { id: string; names: NameMap }

const TAGS_AND_TYPES = `query {
  tags { id typeId parentId names { lang value } }
  tagTypes { id names { lang value } }
}`

/** Every tag and tag type of the household, read from the backend. */
async function readTags(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<{ tags: StoredTag[]; tagTypes: StoredTagType[] }> {
  if (baseURL === CLOUD_WEB_URL) {
    const data = await makeGql(request)<{
      tags: {
        id: string
        typeId: string
        parentId: string | null
        names: Pairs
      }[]
      tagTypes: { id: string; names: Pairs }[]
    }>(TAGS_AND_TYPES)
    return {
      tags: data.tags.map((t) => ({
        id: t.id,
        typeId: t.typeId,
        parentId: t.parentId,
        names: fromPairs(t.names),
      })),
      tagTypes: data.tagTypes.map((t) => ({
        id: t.id,
        names: fromPairs(t.names),
      })),
    }
  }
  const tags = await readRows(page, 'tags')
  const tagTypes = await readRows(page, 'tagTypes')
  return {
    tags: tags.map((t) => ({
      id: t.id as string,
      typeId: t.typeId as string,
      parentId: (t.parentId as string | undefined) ?? null,
      names: (t.names as NameMap | undefined) ?? {},
    })),
    tagTypes: tagTypes.map((t) => ({
      id: t.id as string,
      names: (t.names as NameMap | undefined) ?? {},
    })),
  }
}

async function seedEmpty(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  if (baseURL === CLOUD_WEB_URL) return seedCloudFixture(request, EMPTY_FIXTURE)
  return seedLocalFixture(page, EMPTY_FIXTURE)
}

/**
 * Open the pantry's Add item dialog (`NewItemDialog`), type `text` in its
 * name field and pick the template row `option` (the "Suggested names"
 * group of its inline list). A pick fills the form; there is no other
 * dialog (template fill form). Returns the Add item dialog.
 */
async function pickTemplateInAddDialog(
  page: Page,
  text: string,
  option: string,
): Promise<Locator> {
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await pantry.clickAddItem()
  // The name field of `NewItemDialog`: a combobox labelled Name (名稱)
  const addDialog = page.getByRole('dialog')
  const box = pantry.getAddItemNameInput()
  await box.fill(text)
  await page.getByRole('option', { name: option, exact: true }).click()
  // Only one dialog: the pick opened none
  await expect(page.getByRole('dialog')).toHaveCount(1)
  return addDialog
}

/**
 * The tag menu button of Add Item's Tags section (one per tag type, design
 * B14). Its name is "<type>: <chosen tags>", for example
 * "Category (new): Drinks (new)"; this finds it by a part of that name.
 */
function tagMenuButton(dialog: Locator, namePart: string | RegExp): Locator {
  return dialog.getByRole('button', { name: namePart })
}

/**
 * A tag in the open tag menu, by its name ("Drinks new"). The menu is a
 * portal outside the dialog, and while it is open the dialog is hidden from
 * the a11y tree, so it is found on the page.
 */
function tagMenuItem(page: Page, name: string): Locator {
  return page.getByRole('menuitemcheckbox', { name, exact: true })
}

/** The id of the item page the create went to (`/items/$id`). */
async function createdItemId(page: Page): Promise<string> {
  await page.waitForURL(/\/items\/(?!new)[^/]+\/?$/, { timeout: 10000 })
  const match = new URL(page.url()).pathname.match(/\/items\/([^/]+)/)
  return match?.[1] as string
}

test('user can apply a template to a new item', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a household with no items and no tags, in a TW app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'tw')
  })
  await seedEmpty(page, request, baseURL)

  // When the user types "milk" in the Add item dialog and picks the template
  // row "牛奶 · Milk"
  const addDialog = await pickTemplateInAddDialog(page, 'milk', '牛奶 · Milk')

  // Then Add Item is filled: the name, the units, 936 and 250, Consumable on
  await expect(new PantryPage(page).getAddItemNameInput()).toHaveValue('牛奶')
  await expect(page.locator('#new-item-package-unit')).toHaveValue('瓶')
  await expect(page.locator('#new-item-measurement-unit')).toHaveValue('毫升')
  await expect(page.locator('#new-item-amount-per-package')).toHaveValue('936')
  await expect(page.locator('#new-item-consume-amount')).toHaveValue('250')
  await expect(page.locator('#new-item-consumable')).toBeChecked()
  await expect(page.locator('#new-item-target-unit')).toBeChecked()
  // And the name fold is open with the EN name (design B6, T12)
  const nameFold = addDialog.locator('details').first()
  await expect(nameFold).toHaveAttribute('open', '')
  await expect(nameFold.getByRole('textbox')).toHaveValue('Milk')

  // When the user turns the two "new" tags off in their tag menus, so no
  // tag is made. Each menu stays open after the press (design B14).
  for (const name of ['冷藏', '飲料']) {
    await tagMenuButton(addDialog, `${name}（新）`).click()
    const item = tagMenuItem(page, `${name} 新`)
    await expect(item).toHaveAttribute('aria-checked', 'true')
    await item.click()
    await expect(item).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  // The two new tag types still show, each with nothing chosen
  await expect(tagMenuButton(addDialog, /：無$/)).toHaveCount(2)
  // Then the note is gone: Create adds nothing to the household
  await expect(
    addDialog.getByText('按下「建立」時，也會在家庭中新增：'),
  ).toHaveCount(0)

  // And creates the item
  await addDialog.getByRole('button', { name: '建立「牛奶」' }).click()
  const itemId = await createdItemId(page)

  // Then the Info tab shows the template units and amounts
  await expect(page.locator('#packageUnit')).toHaveValue('瓶')
  await expect(page.locator('#measurementUnit')).toHaveValue('毫升')
  await expect(page.locator('#amountPerPackage')).toHaveValue('936')
  await expect(page.locator('#consumeAmount')).toHaveValue('250')

  // And the backend stores both languages of each name, and no tag
  await expect
    .poll(() => readTemplateItem(page, request, baseURL, itemId))
    .toEqual({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'mL', tw: '毫升' },
      amountPerPackage: 936,
      consumeAmount: 250,
      targetUnit: 'measurement',
      tagIds: [],
    })
  // And the household got no tag and no tag type
  const { tags, tagTypes } = await readTags(page, request, baseURL)
  expect([tags.length, tagTypes.length]).toEqual([0, 0])
})

test('user can type a package unit in the Add item dialog and press Create', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a household with no items, in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedEmpty(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await pantry.clickAddItem()
  const addDialog = page.getByRole('dialog')

  // When the user types a new name, then "bo" in the package unit field, so
  // the unit list is open (bottle, box, bowl)
  await pantry.getAddItemNameInput().fill('Granola')
  await addDialog
    .getByRole('combobox', { name: 'Package Unit', exact: true })
    .fill('bo')
  await expect(unitList(page)).toBeVisible()

  // And presses Create with a normal click, as a person would. The footer
  // is outside the scrolling body, so the list never covers it.
  await addDialog.getByRole('button', { name: 'Create "Granola"' }).click()

  // Then the item is created with the typed unit, not a unit from the list
  await createdItemId(page)
  await expect(page.locator('#packageUnit')).toHaveValue('bo')
})

test('user can create missing template tags', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a household with no items and no tags, in an English app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedEmpty(page, request, baseURL)

  // When the user picks the Milk template in the Add item dialog
  const addDialog = await pickTemplateInAddDialog(page, 'milk', 'Milk · 牛奶')

  // Then both tag types are new rows, and their two tags are chosen "new"
  // tags (one menu per tag type, design B14)
  await expect(
    tagMenuButton(addDialog, 'Preservation (new): Refrigerated (new)'),
  ).toBeVisible()
  await expect(
    tagMenuButton(addDialog, 'Category (new): Drinks (new)'),
  ).toBeVisible()
  // And in the Category menu the parent Drinks needs is a "new" tag, off
  // (design T20)
  await tagMenuButton(addDialog, 'Category (new)').click()
  await expect(tagMenuItem(page, 'Drinks new')).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(tagMenuItem(page, 'Food & Dining new')).toHaveAttribute(
    'aria-checked',
    'false',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  // And the note names what Create adds
  const note = addDialog.getByText(
    'When you press Create, these are added to the household too:',
  )
  await expect(note).toBeVisible()
  await expect(note).toContainText('Refrigerated')
  await expect(note).toContainText('Drinks')
  await expect(note).toContainText('Parent tag: Food & Dining')
  await expect(note).toContainText('Category')
  await expect(note).toContainText('Preservation')

  // When the user creates the item
  await addDialog.getByRole('button', { name: 'Create "Milk"' }).click()
  const itemId = await createdItemId(page)

  // Then the household has the three tags and two tag types, with both
  // names, Drinks under Food & Dining
  const byEn = <Row extends { names: NameMap }>(rows: Row[], en: string) =>
    rows.find((row) => row.names.en === en)
  await expect
    .poll(async () => {
      const { tags, tagTypes } = await readTags(page, request, baseURL)
      const category = byEn(tagTypes, 'Category')
      const preservation = byEn(tagTypes, 'Preservation')
      const food = byEn(tags, 'Food & Dining')
      const drinks = byEn(tags, 'Drinks')
      const cold = byEn(tags, 'Refrigerated')
      return {
        tagCount: tags.length,
        typeNames: tagTypes
          .map((t) => t.names)
          .sort((a, b) => (a.en ?? '').localeCompare(b.en ?? '')),
        drinks: drinks && {
          names: drinks.names,
          parentIsFood: drinks.parentId === food?.id,
          inCategory: drinks.typeId === category?.id,
        },
        food: food && {
          names: food.names,
          parentId: food.parentId,
          inCategory: food.typeId === category?.id,
        },
        cold: cold && {
          names: cold.names,
          inPreservation: cold.typeId === preservation?.id,
        },
      }
    })
    .toEqual({
      tagCount: 3,
      typeNames: [
        { en: 'Category', tw: '類別' },
        { en: 'Preservation', tw: '保存方式' },
      ],
      drinks: {
        names: { en: 'Drinks', tw: '飲料' },
        parentIsFood: true,
        inCategory: true,
      },
      food: {
        names: { en: 'Food & Dining', tw: '飲食' },
        parentId: null,
        inCategory: true,
      },
      cold: {
        names: { en: 'Refrigerated', tw: '冷藏' },
        inPreservation: true,
      },
    })

  // And the item has the two chosen tags, not the parent
  const { tags } = await readTags(page, request, baseURL)
  const idOf = (en: string) => byEn(tags, en)?.id
  await expect
    .poll(async () =>
      [
        ...((await readTemplateItem(page, request, baseURL, itemId))?.tagIds ??
          []),
      ].sort(),
    )
    .toEqual([idOf('Refrigerated'), idOf('Drinks')].sort())
})

test('user can reach Create in a long Add Item on a phone', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given a phone screen, an English app and a household with no tags
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedEmpty(page, request, baseURL)

  // When the user picks Milk: Add Item gets every section, two new tag
  // types and the note, taller than the screen
  const addDialog = await pickTemplateInAddDialog(page, 'milk', 'Milk · 牛奶')
  await expect(
    tagMenuButton(addDialog, 'Preservation (new): Refrigerated (new)'),
  ).toBeAttached()

  // And a tag menu fits the phone screen, works inside the dialog, and
  // Escape closes only the menu and gives the focus back to its button
  const categoryMenu = tagMenuButton(addDialog, 'Category (new)')
  await categoryMenu.scrollIntoViewIfNeeded()
  await categoryMenu.click()
  await expect(page.getByRole('menu')).toBeInViewport({ ratio: 1 })
  await tagMenuItem(page, 'Food & Dining new').click()
  await expect(tagMenuItem(page, 'Food & Dining new')).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(categoryMenu).toBeFocused()
  await expect(categoryMenu).toHaveAccessibleName(
    'Category (new): Food & Dining (new), Drinks (new)',
  )

  // Then Create is on the screen without any scroll (the footer is outside
  // the scrolling body, design T21), and a normal click creates the item
  const create = addDialog.getByRole('button', { name: 'Create "Milk"' })
  await expect(create).toBeInViewport({ ratio: 1 })
  await create.click()
  const itemId = await createdItemId(page)
  await expect
    .poll(
      async () =>
        (await readTemplateItem(page, request, baseURL, itemId))?.names,
    )
    .toEqual({ en: 'Milk', tw: '牛奶' })
})

// ─── The item Info tab filled from a template (template fill form) ──────────

const OLD_MILK = 'aaaaaaaa-c47a-0000-0000-000000000021'

// "milk", EN only, no units, consume 1 pack: the values the "Was" lines name
const OLD_MILK_FIXTURE: Fixture = {
  locations: [{ key: HOME, name: 'My Home', isDefault: true }],
  vendors: [],
  items: [{ id: OLD_MILK, name: 'milk', names: { en: 'milk' } }],
  stocks: [
    { itemId: OLD_MILK, location: HOME, packedQuantity: 1, targetQuantity: 2 },
  ],
  shelves: [],
  recipes: [],
}

async function seedOldMilk(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  if (baseURL === CLOUD_WEB_URL) {
    return seedCloudFixture(request, OLD_MILK_FIXTURE)
  }
  return seedLocalFixture(page, OLD_MILK_FIXTURE)
}

/** Type `text` in the Info tab name and pick the template row `option` */
async function pickTemplateOnInfoTab(page: Page, text: string, option: string) {
  const box = page.getByRole('combobox', { name: /^name$/i })
  await box.fill(text)
  await page
    .getByRole('listbox', { name: 'Suggested names' })
    .getByRole('option', { name: option, exact: true })
    .click()
}

test('user sees the old values under the fields after picking a template on the Info tab', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given an item saved as "milk", consume 1 pack, no units, in an EN app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'en')
  })
  await seedOldMilk(page, request, baseURL)
  await page.goto(`/items/${OLD_MILK}`)
  await expect(page.locator('#name')).toHaveValue('milk')

  // When the user types "Mil" and picks the Milk template
  await pickTemplateOnInfoTab(page, 'Mil', 'Milk · 牛奶')

  // Then the fields fill, and each changed field names its SAVED value
  // (design T1): never the search text "Mil"
  await expect(page.locator('#name')).toHaveValue('Milk')
  await expect(page.locator('#packageUnit')).toHaveValue('bottle')
  await expect(page.locator('#consumeAmount')).toHaveValue('250')
  await expect(page.locator('#name-was')).toHaveText('Was: milk')
  await expect(page.locator('#consumeAmount-was')).toHaveText('Was: 1 pack')
  // A field whose saved value was empty gets no line (B8)
  await expect(page.locator('#packageUnit-was')).toHaveCount(0)
  await expect(page.locator('#amountPerPackage-was')).toHaveCount(0)

  // When the user saves: the tracked unit changed, so the converted amounts
  // dialog asks first (design T11)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const confirm = page.getByRole('alertdialog', {
    name: 'Update stock numbers?',
  })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: /update & save/i }).click()

  // Then the backend has the template values
  await expect
    .poll(() => readTemplateItem(page, request, baseURL, OLD_MILK))
    .toMatchObject({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'mL', tw: '毫升' },
      amountPerPackage: 936,
      consumeAmount: 250,
      targetUnit: 'measurement',
    })
  // And the lines are gone (design T4: a Save ends the fill)
  await expect(page.locator('#name')).toHaveValue('Milk')
  await expect(page.locator('#name-was')).toHaveCount(0)
  await expect(page.locator('#consumeAmount-was')).toHaveCount(0)
})

/** A CSS selector for one open dialog, found by its accessible name. */
async function dialogSelector(page: Page, name: string): Promise<string> {
  const id = await page
    .getByRole('dialog', { name, exact: true })
    .getAttribute('id')
  if (!id) throw new Error(`dialog "${name}" has no id`)
  return `[id="${id}"]`
}

for (const theme of ['light', 'dark'] as const) {
  test(`user can view the template fill without accessibility violations in cloud, ${theme} mode`, async ({
    page,
    request,
    baseURL,
  }) => {
    test.skip(
      baseURL !== CLOUD_WEB_URL,
      'Cloud only: a11y.spec.ts scans the same screens in local and pwa',
    )
    test.setTimeout(60000)
    // Given a household with no items and no tags, in an English app
    await page.addInitScript((dark) => {
      localStorage.setItem('i18n-language', 'en')
      if (dark) localStorage.setItem('theme-preference', 'dark')
    }, theme === 'dark')
    await seedEmpty(page, request, baseURL)

    // When the user types "milk" in the Add item dialog, the list shows the
    // "Suggested names" group
    const pantry = new PantryPage(page)
    await pantry.navigateTo()
    await pantry.clickAddItem()
    const addDialog = page.getByRole('dialog')
    await pantry.getAddItemNameInput().fill('milk')
    await expect(
      page.getByRole('group', { name: 'Suggested names' }),
    ).toBeVisible()
    await injectAxe(page)
    // Then Add Item with the list passes axe
    await checkDialogA11y(page, await dialogSelector(page, 'Add Item'))

    // When the user picks Milk: the name fold opens, two new tag types and
    // the note show
    await page.getByRole('option', { name: 'Milk · 牛奶', exact: true }).click()
    await expect(
      tagMenuButton(addDialog, 'Category (new): Drinks (new)'),
    ).toBeVisible()
    await expect(addDialog.locator('details').first()).toHaveAttribute(
      'open',
      '',
    )
    // Then the filled Add Item passes axe, its tag menu buttons included
    await checkDialogA11y(page, await dialogSelector(page, 'Add Item'))

    // When the user opens the Category tag menu
    await tagMenuButton(addDialog, 'Category (new)').click()
    await expect(tagMenuItem(page, 'Drinks new')).toBeVisible()
    // Then the open menu passes axe. It is scanned alone: while a Radix menu
    // is open, the rest of the page is aria-hidden
    await checkA11y(page, '[role="menu"]', AXE_OPTIONS)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)

    // When the user creates Milk, then picks the Soy Milk template on its
    // Info tab
    await addDialog.getByRole('button', { name: 'Create "Milk"' }).click()
    await createdItemId(page)
    await expect(page.locator('#name')).toHaveValue('Milk')
    await pickTemplateOnInfoTab(page, 'Soy', 'Soy Milk · 豆漿')
    // Then the Info tab with its "Was" line passes axe
    await expect(page.locator('#name-was')).toHaveText('Was: Milk · 牛奶')
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

// Search Create opens Add Item (search Create design,
// docs/features/items/2026-12-04-search-create-add-item-design.md). The
// household has one tag type, Section, with the tag Dairy, and no item.
const SECTION = 'tt-section-search-create'
const DAIRY = 'tag-dairy-search-create'
const DAIRY_FIXTURE: Fixture = {
  ...EMPTY_FIXTURE,
  tagTypes: [{ id: SECTION, name: 'Section', color: 'blue' }],
  tags: [{ id: DAIRY, name: 'Dairy', typeId: SECTION }],
}

const ITEM_IDS = `query { items { id names { lang value } } }`

/** The id of the one item whose TW name is `tw`, read from the backend. */
async function itemIdByTwName(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  tw: string,
): Promise<string | undefined> {
  if (baseURL === CLOUD_WEB_URL) {
    const { items } = await makeGql(request)<{
      items: { id: string; names: Pairs }[]
    }>(ITEM_IDS)
    return items.find((item) => fromPairs(item.names).tw === tw)?.id
  }
  const rows = await readRows(page, 'items')
  return rows.find((row) => (row.names as NameMap | undefined)?.tw === tw)
    ?.id as string | undefined
}

test('user can create an item from a template on a tag Items page', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given the Dairy tag, no item, in a TW app
  await page.addInitScript(() => {
    localStorage.setItem('i18n-language', 'tw')
  })
  if (baseURL === CLOUD_WEB_URL) await seedCloudFixture(request, DAIRY_FIXTURE)
  else await seedLocalFixture(page, DAIRY_FIXTURE)

  // When the user searches "milk" on Dairy's Items page and presses Create
  await page.goto(`/settings/household/tags/${DAIRY}/items?q=milk`)
  await page.getByRole('button', { name: '新增品項', exact: true }).click()

  // Then Add Item opens with the typed name, says the item gets Dairy, and
  // shows Dairy chosen in the Section tag menu
  const addItem = new AddItemDialog(page)
  await expect(addItem.getNameInput()).toHaveValue('milk')
  await expect(addItem.getDialog()).toContainText('會加上這個標籤： Dairy')
  await expect(
    tagMenuButton(addItem.getDialog(), 'Section：Dairy'),
  ).toBeVisible()

  // When the user picks the 牛奶 template
  await page.getByRole('option', { name: '牛奶 · Milk', exact: true }).click()

  // Then the template fills the name and the units
  await expect(addItem.getNameInput()).toHaveValue('牛奶')
  await expect(page.locator('#new-item-package-unit')).toHaveValue('瓶')

  // And Add Item with the line and the fixed tag passes axe, also with the
  // Section menu open (Dairy is a disabled, checked menu item). The menu is
  // a portal outside the dialog, so it is scanned alone.
  await injectAxe(page)
  await checkDialogA11y(page, await dialogSelector(page, '新增品項'))
  await tagMenuButton(addItem.getDialog(), 'Section：Dairy').click()
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'Dairy', exact: true }),
  ).toHaveAttribute('aria-disabled', 'true')
  await checkA11y(page, '[role="menu"]', AXE_OPTIONS)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  // When the user presses Create
  await addItem.createTypedName('牛奶')

  // Then the page stays, and the backend holds the template values and the
  // Dairy tag (with the template's own two tags, made on Create)
  await expect(page).toHaveURL(new RegExp(`/tags/${DAIRY}/items`))
  await expect
    .poll(() => itemIdByTwName(page, request, baseURL, '牛奶'))
    .toBeDefined()
  const itemId = (await itemIdByTwName(
    page,
    request,
    baseURL,
    '牛奶',
  )) as string
  const stored = await readTemplateItem(page, request, baseURL, itemId)
  expect(stored?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
  expect(stored?.consumeAmount).toBe(250)
  expect(stored?.tagIds).toContain(DAIRY)
  // And the item is in the catalog only: no stock row anywhere, as before
  expect(await readStocksForItem(page, request, baseURL, itemId)).toEqual([])
})
