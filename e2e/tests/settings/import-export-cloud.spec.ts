import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

import { expect, test } from '@playwright/test'
import { CLOUD_HOME_LOCATION_NAME } from '../../constants'
import {
  destinationDefaultLocationName,
  expectFixtureStockPerLocation,
  expectStockNotCollapsedOntoDefault,
  FIXTURE_DEFAULT_LOCATION_NAME,
  FIXTURE_STOCK_BY_LOCATION,
} from '../../helpers/backupAssertions'
import { ensureCloudHomeLocation } from '../../helpers/cloudSeed'
import {
  cleanupCloudData,
  forgetDeletedHousehold,
} from '../../helpers/cloudTeardown'
import { readLocations, readStocksForItem } from '../../helpers/stockReadback'
import { ItemPage } from '../../pages/ItemPage'
import { PantryPage } from '../../pages/PantryPage'
import { SettingsPage } from '../../pages/SettingsPage'
import { ShoppingPage } from '../../pages/ShoppingPage'
import { RecipeDetailPage } from '../../pages/settings/RecipeDetailPage'
import { RecipesPage } from '../../pages/settings/RecipesPage'
import { makeGql } from '../../utils/cloud'

const CLOUD_FIXTURE_PATH = path.resolve(
  __dirname,
  '../../fixtures/cloud-backup.json',
)
const LOCAL_FIXTURE_PATH = path.resolve(
  __dirname,
  '../../fixtures/local-backup.json',
)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cloudFixture = JSON.parse(
  fs.readFileSync(CLOUD_FIXTURE_PATH, 'utf-8'),
) as any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const localFixture = JSON.parse(
  fs.readFileSync(LOCAL_FIXTURE_PATH, 'utf-8'),
) as any
const CLOUD_ITEM_ID: string = cloudFixture.items[0].id
const LOCAL_ITEM_ID: string = localFixture.items[0].id
const CLOUD_VENDOR_ID: string = cloudFixture.vendors[0].id
const LOCAL_VENDOR_ID: string = localFixture.vendors[0].id
// The fixtures' NON-default locations keep their own ids through every import.
// Since households H4 (decision T16) a CLOUD backup keeps EVERY location id,
// its default included; only a LOCAL backup's default, `'local'`, goes where
// the user picks in "Import into which location?". So these two can always be
// asserted verbatim after a round trip.
const CLOUD_OFFICE_ID: string = cloudFixture.locations[1].id
const LOCAL_OFFICE_ID: string = localFixture.locations[1].id

test.beforeEach(async ({ request }) => {
  await cleanupCloudData(request)
})

// Prevent the empty-data redirect to /onboarding so the settings/import UI stays
// reachable even before/after data exists (mirrors import-export-local.spec.ts).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
})

// Helper: seed all fixture entities via GraphQL bulk create mutations.
//
// THIS IS THE SPEC'S OWN SEED, NOT `e2e/helpers/cloudSeed.ts`'s, and PR 4b task
// 8 extended it rather than switching over. The shared helper's `Fixture` type
// (helpers/fixture.ts) describes locations, vendors, items, stocks, shelves and
// recipes — and nothing else. `verifyRelations` below asserts a TAG, a TAG
// TYPE, an inventory LOG and a CART ITEM, none of which that type can express.
// Moving to it would mean widening `Fixture` and both seed halves, which would
// touch the five other specs that already use them, for no gain here.
//
// Returns the real location ids, keyed by the FIXTURE's own location ids, so a
// caller can name a location the seed placed.
async function seedCloudFixture(
  request: import('@playwright/test').APIRequestContext,
): Promise<Record<string, string>> {
  const gql = makeGql(request)

  // 1. LOCATIONS FIRST, before anything that names one.
  //
  // The fixture's default location is not created: first sign-in already
  // made the household's "Home" with a cuid id, at `order` 0. So the
  // fixture's default id is MAPPED onto that row's id and the row is renamed,
  // the same thing `helpers/cloudSeed.ts` does. Cloud has had no `isDefault`
  // column since households H3a task 3.14; the `isDefault` keys read below are
  // the backup FILE's own keys.
  //
  // Every NON-default location is created with the fixture's OWN id, through
  // `bulkCreateLocations` (`LocationInput.id` is required, PR 4a). That is what
  // lets a test assert a cart id or a log's location verbatim after a round
  // trip.
  const fixtureLocations = cloudFixture.locations as Array<
    Record<string, unknown>
  >
  const fixtureDefault = fixtureLocations.find((loc) => loc.isDefault === true)
  if (!fixtureDefault)
    throw new Error('cloud-backup.json marks no default location')

  const serverDefault = await ensureCloudHomeLocation(request)
  const locationIds: Record<string, string> = {
    [fixtureDefault.id as string]: serverDefault.id,
  }
  for (const loc of fixtureLocations) {
    if (loc.isDefault === true) continue
    locationIds[loc.id as string] = loc.id as string
  }
  if (serverDefault.name !== fixtureDefault.name) {
    await gql(
      `mutation ($id: ID!, $name: String!) { updateLocation(id: $id, input: { name: $name }) { id } }`,
      { id: serverDefault.id, name: fixtureDefault.name },
    )
  }
  await gql(
    `mutation BulkCreateLocations($locations: [LocationInput!]!) { bulkCreateLocations(locations: $locations) { id } }`,
    {
      locations: fixtureLocations
        .filter((loc) => loc.isDefault !== true)
        .map((loc) => ({
          id: loc.id,
          name: loc.name,
          order: loc.order,
          createdAt: loc.createdAt,
          updatedAt: loc.updatedAt,
        })),
    },
  )

  const resolveLocation = (id: unknown): string => {
    const real = locationIds[id as string]
    if (!real)
      throw new Error(
        `seedCloudFixture: unknown fixture location id "${String(id)}"`,
      )
    return real
  }

  // Insert in dependency order: tagTypes → tags → vendors → items → stocks → recipes → logs → carts → cartItems
  await gql(
    `mutation BulkCreateTagTypes($tagTypes: [TagTypeInput!]!) { bulkCreateTagTypes(tagTypes: $tagTypes) { id } }`,
    { tagTypes: cloudFixture.tagTypes },
  )
  await gql(
    `mutation BulkCreateTags($tags: [TagInput!]!) { bulkCreateTags(tags: $tags) { id } }`,
    { tags: cloudFixture.tags },
  )
  await gql(
    `mutation BulkCreateVendors($vendors: [VendorInput!]!) { bulkCreateVendors(vendors: $vendors) { id } }`,
    { vendors: cloudFixture.vendors },
  )
  await gql(
    `mutation BulkCreateItems($items: [ItemInput!]!) { bulkCreateItems(items: $items) { id } }`,
    {
      // The five per-location state fields are stripped HERE, at the call site,
      // and NOT from `e2e/fixtures/cloud-backup.json`.
      //
      // The fixture is a backup PAYLOAD and carrying them is correct: a real
      // pre-v15 export has them inline on each item, and that is the shape
      // `upgradeLegacyPayload` has to be able to read. What is not
      // correct is forwarding them into `ItemInput`, which has declared none of
      // the five since cloud locations PR 5 — the server answers `Field
      // "targetQuantity" is not defined by type "ItemInput". Did you mean
      // "targetUnit"?` and the whole seed throws.
      //
      // The app's own import path already does this, in `toItemInput`
      // (apps/web/src/lib/importData.ts), so this seed is only matching it. The
      // real per-location numbers arrive in the next step, through
      // `bulkCreateItemStocks`, where each row names its location.
      items: (cloudFixture.items as Array<Record<string, unknown>>).map(
        ({
          targetQuantity: _targetQuantity,
          refillThreshold: _refillThreshold,
          packedQuantity: _packedQuantity,
          unpackedQuantity: _unpackedQuantity,
          dueDate: _dueDate,
          ...config
        }) => config,
      ),
    },
  )
  // 2. STOCK, after the items and the locations it joins.
  //
  // THIS IS NEW IN PR 4b TASK 8, AND WITHOUT IT THIS SPEC CANNOT PASS. Until
  // task 6 the server's `mirrorStockToDefaultLocation` gave every imported item
  // a stock row at the caller's default location, so a seed that wrote no stock
  // still produced a visible pantry. That mirror is gone, and a cloud seed that
  // writes an item and no stock row now writes an item that is in the catalog
  // and in no location — invisible in the pantry, with no error anywhere.
  // Measured on this branch before this block existed: both tests in this file
  // failed on `getByRole('heading', { name: 'Fixture Item', level: 3 })`,
  // "element(s) not found". See e2e/CLAUDE.md, "A seed that writes an item must
  // also write its stock — in BOTH modes".
  await gql(
    `mutation BulkCreateItemStocks($itemStocks: [ItemStockImportInput!]!) { bulkCreateItemStocks(itemStocks: $itemStocks) { id } }`,
    {
      itemStocks: (
        cloudFixture.itemStocks as Array<Record<string, unknown>>
      ).map((stock) => ({
        ...stock,
        locationId: resolveLocation(stock.locationId),
      })),
    },
  )
  await gql(
    `mutation BulkCreateRecipes($recipes: [RecipeInput!]!) { bulkCreateRecipes(recipes: $recipes) { id } }`,
    { recipes: cloudFixture.recipes },
  )
  await gql(
    `mutation BulkCreateInventoryLogs($logs: [InventoryLogInput!]!) { bulkCreateInventoryLogs(logs: $logs) { id } }`,
    {
      // Each log's own `locationId`, mapped through the same table. A log
      // naming a location the household does not hold is refused with
      // `FORBIDDEN`, for the whole batch, by `resolveLogLocations`
      // (apps/server/src/resolvers/import.resolver.ts). Until households H4
      // task E.3 it fell back to the caller's first location, silently. So the
      // fixture's default log has to be mapped here either way.
      logs: (cloudFixture.inventoryLogs as Array<Record<string, unknown>>).map(
        (log) => ({ ...log, locationId: resolveLocation(log.locationId) }),
      ),
    },
  )
  await gql(
    `mutation BulkCreateShoppingCarts($carts: [ShoppingCartInput!]!) { bulkCreateShoppingCarts(carts: $carts) { id } }`,
    // Permanent carts (v13+) carry only `id` (+ optional `lastPurchasedAt`). The
    // fixture deliberately keeps legacy `status`/`createdAt` to exercise
    // backward-compat *import*, but this direct GraphQL seed must send only the
    // fields `ShoppingCartInput` accepts, or the server rejects it (BAD_USER_INPUT).
    {
      carts: (cloudFixture.shoppingCarts as Array<Record<string, unknown>>).map(
        (c) => ({
          id: c.id,
          ...(c.lastPurchasedAt != null
            ? { lastPurchasedAt: c.lastPurchasedAt }
            : {}),
        }),
      ),
    },
  )
  await gql(
    `mutation BulkCreateCartItems($cartItems: [CartItemInput!]!) { bulkCreateCartItems(cartItems: $cartItems) { id } }`,
    { cartItems: cloudFixture.cartItems },
  )

  return locationIds
}

// Helper: run all 6 relation verifications after any import, then the location
// and quantity checks shared with the local spec (helpers/backupAssertions.ts).
//
// `itemId` is a parameter because the two fixtures use different id formats —
// `cloud-backup.json` has ObjectId-shaped ids, `local-backup.json` has UUIDs —
// and the stock readback has to name the item.
//
// `homeName` is the location the backup's default rows are on: "Home" when a
// LOCAL backup was put there through "Import into which location?", the
// backup's own "Fixture Home" when a CLOUD backup came back under its own ids
// (households H4, decision T16). `extraLocationNames` are locations the
// destination holds besides the fixture's three, which must stay empty. The
// test switches to `homeName` first, because the pantry lists the active
// location only. Since the owner decision of 2026-11-17 (option B) a restore
// into a new household already moves the user off its empty "Home" onto the
// backup's first location, so for a cloud backup this switch changes nothing;
// the test "every location back under its own id" proves that without it.
async function verifyRelations(
  page: import('@playwright/test').Page,
  request: import('@playwright/test').APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
  homeName: string = destinationDefaultLocationName(baseURL),
  extraLocationNames: string[] = [],
) {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  const shopping = new ShoppingPage(page)
  const recipes = new RecipesPage(page)
  const recipeDetail = new RecipeDetailPage(page)

  // 1. Item in pantry, at the location the backup's default rows are on
  await pantry.navigateTo()
  await switchToLocation(page, homeName)
  await expect(pantry.getItemCard('Fixture Item')).toBeVisible()

  // 2. Tag assigned to item
  await pantry.getItemCard('Fixture Item').click()
  await page.waitForURL(/\/items\//)
  await item.navigateToTab('tags')
  await expect(item.getTagBadge('Fixture Tag')).toBeVisible()

  // 3. Vendor assigned to item
  await item.navigateToTab('vendors')
  await expect(item.getAssignedVendorBadge('Fixture Vendor')).toBeVisible()

  // 4. Inventory log entry
  await item.navigateToLogTab()
  await expect(item.getLogEntries()).toHaveCount(1)

  // 5. Recipe has item as ingredient
  await recipes.navigateTo()
  await recipes.getRecipeCard('Fixture Recipe').click()
  await page.waitForURL(/\/settings\/household\/recipes\//)
  const recipeId = page
    .url()
    .match(/\/settings\/household\/recipes\/([^/]+)/)?.[1]
  if (!recipeId) throw new Error('Could not extract recipe ID from URL')
  await recipeDetail.navigateToItems(recipeId)
  await expect(
    recipeDetail.getAssignedItemCheckbox('Fixture Item'),
  ).toBeVisible()

  // 6. Item appears inside its vendor's cart.
  // /shopping is now a vendor-grouped overview (one VendorCartCard per vendor) —
  // individual item cards live inside a vendor cart at /shopping/<vendorId>.
  // The Fixture Item is assigned to "Fixture Vendor", so it is listed (as a
  // pending item) on that vendor's cart page.
  await shopping.navigateTo()
  await shopping.clickVendorCartCard('Fixture Vendor')
  await expect(shopping.getItemCard('Fixture Item')).toBeVisible()

  // 7. Every location came back, and each one holds its OWN quantities.
  //    Until PR 4b task 8 this file asserted no location and no quantity at
  //    all, so an imported item could land in the wrong location — or in
  //    none — and every check above still passed.
  await expectFixtureStockPerLocation(
    page,
    request,
    baseURL,
    itemId,
    homeName,
    extraLocationNames,
  )

  // 8. And the two non-default locations' stock is not sitting on the
  //    default. `expectStockNotCollapsedOntoDefault` reads the default as the
  //    FIRST location, which is a tie on `order` when an extra "Home" is
  //    there, so it runs only without one.
  if (extraLocationNames.length === 0) {
    await expectStockNotCollapsedOntoDefault(page, request, baseURL, itemId)
  }
}

// Make `name` the active location through the desktop sidebar switcher
// (`LocationSwitcher`, `variant="full"`). Playwright's default viewport is
// desktop width, so the sidebar copy is the visible one.
async function switchToLocation(
  page: import('@playwright/test').Page,
  name: string,
) {
  const switcher = page
    .getByRole('navigation', { name: 'Sidebar navigation' })
    .getByRole('button', { name: /switch location/i })
  await switcher.click()
  await page.getByRole('menuitem', { name, exact: true }).click()
  await expect(switcher).toContainText(name)
}

// How many of the caller's carts AT ONE LOCATION hold this item.
//
// This is the only way to read a `Cart` row's `locationId` COLUMN through
// GraphQL: the `Cart` type exposes `id` and `lastPurchasedAt` and nothing else
// (apps/server/src/schema/cart.graphql). `cartItemCountByItem(itemId,
// locationId:)` resolves through the relation filter
// `where: { itemId, userId, cart: { locationId } }`, so it reads the column
// rather than parsing the id — which is exactly the difference this spec has
// to see. A cart whose id SAYS one location while its column says another
// answers 0 here and 1 at the other location.
async function cartCountAt(
  request: import('@playwright/test').APIRequestContext,
  itemId: string,
  locationId: string,
): Promise<number> {
  const gql = makeGql(request)
  const { cartItemCountByItem } = await gql<{ cartItemCountByItem: number }>(
    `query ($itemId: ID!, $locationId: ID) { cartItemCountByItem(itemId: $itemId, locationId: $locationId) }`,
    { itemId, locationId },
  )
  return cartItemCountByItem
}

/** Every log the account holds, with its location and its message fields. */
async function readLogs(
  request: import('@playwright/test').APIRequestContext,
): Promise<Array<Record<string, unknown>>> {
  const gql = makeGql(request)
  const { inventoryLogs } = await gql<{
    inventoryLogs: Array<Record<string, unknown>>
  }>(
    `query { inventoryLogs { id itemId locationId delta quantity logKey logParams } }`,
  )
  return inventoryLogs
}

test('user can export and re-import cloud data (cloud → cloud)', async ({
  page,
  request,
  baseURL,
}) => {
  // This one test needs more than the default 30s. Measured 2026-10-04: it
  // takes 36.5s. It is the only test here that does a FULL cloud round trip —
  // seed, export, clearAllData, re-import — and then walks `verifyRelations`'
  // seven UI steps plus PR 4b's location and quantity readbacks.
  //
  // NOT a flake, and it was first misread as one. Three measurements say so:
  // it failed again when its spec ran alone at load average 1.65; the page
  // snapshot taken at the failure shows the element PRESENT, so the data had
  // restored correctly and only the assertion ran out of time; and the same
  // test passes in 36.5s with `--timeout=90000`.
  //
  // Deliberately on this test and not on the `cloud` project. Raising the
  // project's budget would mean the next test that quietly grows to 45s tells
  // nobody. Every test in this file that does a full seed, export and import
  // carries this same line; see `REIMPORT_TIMEOUT_MS` below for the three
  // re-import tests. (This comment said "the other five tests pass inside 30s"
  // until 2026-11-15, by which time three of them no longer did.)
  test.setTimeout(60000)

  const settings = new SettingsPage(page)

  // Given: all fixture entities seeded via GraphQL
  await seedCloudFixture(request)

  // Visit pantry first to populate Apollo cache
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  // When: export via UI
  await settings.navigateTo()
  const download = await settings.triggerExport()
  const downloadPath = await download.path()
  if (!downloadPath) throw new Error('Download path is null')

  // Then: clear all cloud data
  await cleanupCloudData(request)
  // And: the page forgets the deleted household, or the household guard
  // reloads it during the import (see `forgetDeletedHousehold`)
  await forgetDeletedHousehold(page)

  // When: import the downloaded file
  await settings.navigateTo()
  await settings.triggerImport(downloadPath)
  await settings.waitForImportDone('cloud')

  // Then: verify all relations, including each location's own quantities.
  // The backup's three locations came back under their own ids (households
  // H4, decision T16), so its default is "Fixture Home" again. The new
  // household's own "Home" (first sign-in, after the cleanup) stays beside
  // them, empty, and the user is moved off it: see the test "every location
  // back under its own id".
  await verifyRelations(
    page,
    request,
    baseURL,
    CLOUD_ITEM_ID,
    FIXTURE_DEFAULT_LOCATION_NAME,
    [CLOUD_HOME_LOCATION_NAME],
  )
})

test('user can import a local backup into cloud mode (local → cloud)', async ({
  page,
  request,
  baseURL,
}) => {
  // Over the default 30s since households H4 added "Import into which
  // location?" and `importCheck`. Measured 2026-11-18 at load average 2.5 to
  // 2.8: 28.2s in a run of the whole spec, and 32.4s (hooks included) in a run
  // with `--trace on`, where the import alone took 12.9s and the dialog 4.4s.
  // It failed on the 30s budget in two runs of the full gate that day.
  test.setTimeout(60000)
  const settings = new SettingsPage(page)

  // Given: no existing cloud data (beforeEach cleanup ran)
  // When: import local fixture (UUID IDs — regression test for the UUID→ObjectId bug)
  await settings.navigateTo()
  await settings.triggerImport(LOCAL_FIXTURE_PATH)
  // And: "Import into which location?" asks where the backup's default goes
  // (households H4 decision O3); the user keeps the household's "Home"
  await settings.chooseImportLocation(CLOUD_HOME_LOCATION_NAME)
  await settings.waitForImportDone('cloud')

  // Then: verify all relations, including each location's own quantities
  await verifyRelations(page, request, baseURL, LOCAL_ITEM_ID)
})

// The budget for the three re-import tests below: seed, export,
// `cleanupCloudData`, import, then read back. Each does the same work as the
// cloud → cloud test above, and they need more than Playwright's default 30s.
//
// Measured 2026-11-15 on `feature/households-h3b`, the three run alone with
// `--timeout=90000` at load average 2.2: 32.7s, 29.2s and 24.0s. A trace of the
// first one: hooks and seed 13.8s, export and cleanup 5.5s, import 10.9s. Almost
// all of it is round trips to the shared Neon test database, one or more per
// GraphQL call.
//
// WHY THE FAILURE LOOKED LIKE A DATA BUG. When the 30s ran out in the middle of
// the import, `afterEach` ran `cleanupCloudData` (it did until E2E speed plan
// task S.3) while the page was still sending
// import mutations. The cleanup deleted the household's rows under them, so the
// next mutation failed with a Postgres error: `deadlock detected` in
// `cartItem.upsert`, a foreign-key error on `CartItem_itemId_fkey` or
// `ItemStock_itemId_fkey`, or an error in `itemTag.createMany`. The page snapshot
// is taken AFTER the hooks, so it showed that error. Which one depends only on
// which mutation was in flight. Bug doc:
// `docs/global/bugs/2026-11-15-bug-reimport-tests-over-time-budget.md`.
const REIMPORT_TIMEOUT_MS = 60000

// SINCE HOUSEHOLDS H4 A CLOUD BACKUP KEEPS EVERY LOCATION ID (decision T16).
//
// This test was "keeps every location and gains no stray default". It said
// that a backup restored into a new household must give exactly three
// locations: the web's remap put the backup's default onto the household's
// own first location. Task E.4 deleted that remap. The backup's three
// locations now come back under their OWN ids, and the new household's own
// "Home" (first sign-in, after `/e2e/cleanup` deleted the household) stays
// beside them, empty. So the answer is now FOUR locations, and the test pins
// that on purpose.
//
// Decision 6 (choice A) deletes that empty "Home" only after a `clear`
// import. A restore with no conflict runs `skip`, so the "Home" stays. The
// owner decided on 2026-11-17 (option B) to keep it, and to move the user OFF
// it instead: after a `skip` or `replace` import, an active location with no
// stock row is swapped for the backup's first location by `order`
// (`locationToShowAfterImport` in apps/web/src/lib/importData.ts). This test
// pins that too. The user is put on "Home" BEFORE the import, on purpose: the
// browser still remembers the OLD household's "Home" id, and that id comes
// back as "Fixture Home" (the seed renamed it). Left alone, the page could
// still hold that id when the import starts, and "Fixture Home" would show
// with no switch at all.
test('user re-importing a cloud backup into a new household gets every location back under its own id and is shown the first one', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(REIMPORT_TIMEOUT_MS)
  const settings = new SettingsPage(page)

  // Given: three locations with three different stock quantities
  await seedCloudFixture(request)
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  // When: the account is exported, cleared, and the backup imported
  await settings.navigateTo()
  const download = await settings.triggerExport()
  const downloadPath = await download.path()
  if (!downloadPath) throw new Error('Download path is null')
  const backup = JSON.parse(fs.readFileSync(downloadPath, 'utf-8')) as {
    locations: { id: string; name: string }[]
  }
  await cleanupCloudData(request)
  // And: the page forgets the deleted household, or the household guard
  // reloads it during the import (see `forgetDeletedHousehold`)
  await forgetDeletedHousehold(page)
  // And: the user is on the new household's own "Home", which is empty
  await page.goto('/')
  await switchToLocation(page, CLOUD_HOME_LOCATION_NAME)
  await settings.navigateTo()
  await settings.triggerImport(downloadPath)
  await settings.waitForImportDone('cloud')

  // Then: with no switch by the user, the pantry shows the backup's first
  // location, "Fixture Home", and its item. Without the switch it would show
  // "Home" and no item.
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await expect(
    page
      .getByRole('navigation', { name: 'Sidebar navigation' })
      .getByRole('button', { name: /switch location/i }),
  ).toContainText(FIXTURE_DEFAULT_LOCATION_NAME)
  await expect(pantry.getItemCard('Fixture Item')).toBeVisible()

  // And: the backup's three locations, each holding its own numbers, plus
  // the new household's empty "Home"
  await expectFixtureStockPerLocation(
    page,
    request,
    baseURL,
    CLOUD_ITEM_ID,
    FIXTURE_DEFAULT_LOCATION_NAME,
    [CLOUD_HOME_LOCATION_NAME],
  )

  // And: each of the backup's locations has its OWN id from the file. A remap
  // that put "Fixture Home" onto the new "Home" would fail here, and so would
  // an import that gave any location a new id.
  const restored = await readLocations(page, request, baseURL)
  expect(backup.locations).toHaveLength(3)
  for (const location of backup.locations) {
    expect(restored.find((l) => l.id === location.id)?.name).toBe(location.name)
  }
  // And: the "Home" is a different location from all three
  const home = restored.find((l) => l.name === CLOUD_HOME_LOCATION_NAME)
  expect(backup.locations.map((l) => l.id)).not.toContain(home?.id)
})

test('user re-importing a cloud backup keeps each cart at its own location', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(REIMPORT_TIMEOUT_MS)
  const settings = new SettingsPage(page)

  // Given: the fixture's one cart sits at Fixture Office, NOT at the default
  expect(cloudFixture.shoppingCarts[0].id).toBe(
    `${CLOUD_OFFICE_ID}:${CLOUD_VENDOR_ID}`,
  )
  await seedCloudFixture(request)
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  // When: the account is exported, cleared, and the backup imported
  await settings.navigateTo()
  const download = await settings.triggerExport()
  const downloadPath = await download.path()
  if (!downloadPath) throw new Error('Download path is null')
  await cleanupCloudData(request)
  // And: the page forgets the deleted household, or the household guard
  // reloads it during the import (see `forgetDeletedHousehold`)
  await forgetDeletedHousehold(page)
  await settings.navigateTo()
  await settings.triggerImport(downloadPath)
  await settings.waitForImportDone('cloud')

  // Then: the cart's `locationId` COLUMN still says Fixture Office, read
  // through the relation filter rather than by parsing the id. This is the
  // real-SQL half of the cart-prefix proof: task 1's unit test pins the id the
  // client SENDS, and nothing until now confirmed which column Postgres wrote.
  expect(await cartCountAt(request, CLOUD_ITEM_ID, CLOUD_OFFICE_ID)).toBe(1)

  // And the backup's default location ("Fixture Home", back under its own id
  // since households H4) holds no cart for it. Until H4 task E.3 a cart whose
  // location was not there yet fell back to the caller's first location,
  // silently, and these two numbers swapped. Now such a cart is refused.
  // Looked up by NAME: the new household's own "Home" shares `order` 0 with
  // it, so "first location" is a tie broken by id.
  const defaultLocation = (await readLocations(page, request, baseURL)).find(
    (l) => l.name === FIXTURE_DEFAULT_LOCATION_NAME,
  )
  if (!defaultLocation) throw new Error('no "Fixture Home" after the import')
  // That row really is the default: it holds the default's stock. Without
  // this, a lookup that picked a location holding nothing (Fixture Cabin has
  // no cart either) would pass the zero count below too.
  expect(
    (await readStocksForItem(page, request, baseURL, CLOUD_ITEM_ID))
      .filter((row) => row.locationId === defaultLocation.id)
      .map((row) => row.packedQuantity),
  ).toEqual([FIXTURE_STOCK_BY_LOCATION.DEFAULT.packedQuantity])
  expect(await cartCountAt(request, CLOUD_ITEM_ID, defaultLocation.id)).toBe(0)
})

test('user re-importing a cloud backup keeps each log’s location and message', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(REIMPORT_TIMEOUT_MS)
  const settings = new SettingsPage(page)

  // Given: two logs — one at the default location, one at Fixture Office —
  // each carrying a `logKey` and `logParams`. Before PR 4b the cloud export
  // selected neither of those two fields, so every cloud backup lost every
  // log's message.
  await seedCloudFixture(request)
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  // When: the account is exported, cleared, and the backup imported
  await settings.navigateTo()
  const download = await settings.triggerExport()
  const downloadPath = await download.path()
  if (!downloadPath) throw new Error('Download path is null')
  await cleanupCloudData(request)
  // And: the page forgets the deleted household, or the household guard
  // reloads it during the import (see `forgetDeletedHousehold`)
  await forgetDeletedHousehold(page)
  await settings.navigateTo()
  await settings.triggerImport(downloadPath)
  await settings.waitForImportDone('cloud')

  // Then: both logs are back, one at each location, with their messages. The
  // default is looked up by NAME, for the reason given in the cart test above.
  const defaultLocation = (await readLocations(page, request, baseURL)).find(
    (l) => l.name === FIXTURE_DEFAULT_LOCATION_NAME,
  )
  if (!defaultLocation) throw new Error('no "Fixture Home" after the import')
  const logs = await readLogs(request)

  expect(
    logs
      .map((log) => ({
        locationId:
          log.locationId === defaultLocation.id ? 'DEFAULT' : log.locationId,
        logKey: log.logKey,
        logParams: log.logParams,
      }))
      .sort((a, b) => String(a.logKey).localeCompare(String(b.logKey))),
  ).toEqual([
    {
      locationId: CLOUD_OFFICE_ID,
      logKey: 'log.consumed',
      logParams: { amount: 1, unit: 'package' },
    },
    {
      locationId: 'DEFAULT',
      logKey: 'log.purchased',
      logParams: { amount: 1, unit: 'package' },
    },
  ])
})

test('user copying a local pantry to cloud keeps every location’s stock', async ({
  page,
  request,
  baseURL,
}) => {
  const settings = new SettingsPage(page)

  // Given: a LOCAL backup whose default location is the `'local'` sentinel and
  // whose other two locations carry UUID ids. The `'local'` rows must go to
  // the location the user picks, and the other two keep their ids.
  expect(localFixture.locations[0].id).toBe('local')
  expect(localFixture.shoppingCarts[0].id).toBe(
    `${LOCAL_OFFICE_ID}:${LOCAL_VENDOR_ID}`,
  )

  // When: it is imported into cloud mode (beforeEach left the account empty),
  // and the user keeps "Home" in "Import into which location?". The dialog
  // opens with the first location checked (households H4 decision O3)
  await settings.navigateTo()
  await settings.triggerImport(LOCAL_FIXTURE_PATH)
  await expect(
    settings
      .getImportLocationDialog()
      .getByRole('radio', { name: CLOUD_HOME_LOCATION_NAME }),
  ).toBeChecked()
  await settings.chooseImportLocation(CLOUD_HOME_LOCATION_NAME)
  await settings.waitForImportDone('cloud')

  // Then: three locations, each holding its own numbers, with the backup's
  // default rows on "Home". A single-location fixture could not fail this:
  // "the location the payload named" and "the picked location" would be the
  // same id.
  await expectFixtureStockPerLocation(
    page,
    request,
    baseURL,
    LOCAL_ITEM_ID,
    destinationDefaultLocationName(baseURL),
  )
  await expectStockNotCollapsedOntoDefault(
    page,
    request,
    baseURL,
    LOCAL_ITEM_ID,
  )

  // And the cart the local pantry kept at its Office is at the Office here
  expect(await cartCountAt(request, LOCAL_ITEM_ID, LOCAL_OFFICE_ID)).toBe(1)
  const defaultLocation = (await readLocations(page, request, baseURL)).find(
    (l) => l.isHome,
  )
  if (!defaultLocation) throw new Error('no default location after the import')
  expect(await cartCountAt(request, LOCAL_ITEM_ID, defaultLocation.id)).toBe(0)
})

// A RESTORE INTO THE SAME HOUSEHOLD, AFTER A NEW LOCATION WAS MOVED TO THE TOP.
//
// Owed by the review of households H3a task 3.12. Then the web app's import
// remap put a cloud backup's default (its first location by `order`) onto the
// destination's FIRST location, and a same-household check in
// `buildLocationRemap` (commit 79c92fec) kept Home's rows on Home. Since
// households H4 task E.4 a cloud backup keeps EVERY location id (decision
// T16) and the cloud remap is gone, so no check is needed. This test now
// guards that rule: a backup's rows go back to the location they came from,
// whichever location is first.
//
// So: back up a household whose first location is Home, add "Attic" and move
// it to the top, then restore the backup. A rule that put the backup's
// default onto the first location would write Home's stock, carts and logs
// under Attic. The unit tests in importData.test.ts prove the payload the web
// SENDS; only this proves where the server WRITES it.
//
// Home holds one stock row, one log (from the fixture) and one cart item (added
// below), each with an id of its own. After the export, the item is REMOVED
// from Home, which deletes all three. So the restore has to CREATE them again,
// and a created row takes whatever location the import gives it.
//
// Why the removal: a row that still EXISTS mostly stays where it is, whatever
// the import says. `bulkUpsertItemStocks` updates the quantities only, and
// `bulkUpsertInventoryLogs` writes `locationId` in `create` only
// (apps/server/src/resolvers/import.resolver.ts). Before the removal was added,
// only the cart item under "Replace matches" could see a wrong location, because
// `bulkUpsertCartItems` writes `cartId` in `update` too.
//
// What each strategy re-creates:
//   - the log and the cart item, under both strategies (their ids are gone, so
//     they are not conflicts and go on the create pass);
//   - the stock row under "Replace matches" only. "Skip conflicts" sends stock
//     only for items it creates (`stocksForItems` in importData.ts), and the
//     item still exists, so Home's stock stays gone.
for (const strategy of ['Skip conflicts', 'Replace matches'] as const) {
  test(`user restoring a same-household backup with "${strategy}" puts Home's removed rows back on Home after a new location is moved to the top`, async ({
    page,
    request,
    baseURL,
  }) => {
    // A full seed, export and import, like the cloud → cloud test above
    test.setTimeout(60000)
    const settings = new SettingsPage(page)
    const gql = makeGql(request)

    // Given a household whose first location is Home, with Fixture Office and
    // Fixture Cabin after it
    const locationIds = await seedCloudFixture(request)
    const fixtureDefault = (
      cloudFixture.locations as Array<{ id: string; isDefault?: boolean }>
    ).find((loc) => loc.isDefault === true)
    if (!fixtureDefault) throw new Error('cloud-backup.json has no default')
    const homeId = locationIds[fixtureDefault.id]
    if (!homeId) throw new Error('the seed returned no id for Home')

    // And one cart item in the vendor's cart AT HOME (the fixture's only cart
    // is at Fixture Office)
    const { vendorCart } = await gql<{ vendorCart: { id: string } }>(
      `query ($vendorId: ID, $locationId: ID!) { vendorCart(vendorId: $vendorId, locationId: $locationId) { id } }`,
      { vendorId: CLOUD_VENDOR_ID, locationId: homeId },
    )
    await gql(
      `mutation ($cartId: ID!, $itemId: ID!, $quantity: Int!) { addToCart(cartId: $cartId, itemId: $itemId, quantity: $quantity) { id } }`,
      { cartId: vendorCart.id, itemId: CLOUD_ITEM_ID, quantity: 3 },
    )
    expect(await cartCountAt(request, CLOUD_ITEM_ID, homeId)).toBe(1)

    // And the household is backed up
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await settings.navigateTo()
    const download = await settings.triggerExport()
    const downloadPath = await download.path()
    if (!downloadPath) throw new Error('Download path is null')

    // And the item is removed from Home after the backup. This deletes Home's
    // stock row, its log and its cart item in one transaction. It needs the
    // location role `organizer`, which the test user holds on Home: first
    // sign-in made Home and its organizer row (`createFirstLocation`).
    await gql(
      `mutation ($itemId: ID!, $locationId: ID!) { removeItemFromLocation(itemId: $itemId, locationId: $locationId) }`,
      { itemId: CLOUD_ITEM_ID, locationId: homeId },
    )
    // Precondition: Home holds no stock, cart item or log for the item now.
    // Without this, a removal that did nothing would leave the old rows in
    // place, and the checks below would pass against a wrong location rule too.
    const stocksAfterRemoval = await readStocksForItem(
      page,
      request,
      baseURL,
      CLOUD_ITEM_ID,
    )
    expect(
      stocksAfterRemoval.filter((row) => row.locationId === homeId),
    ).toEqual([])
    expect(await cartCountAt(request, CLOUD_ITEM_ID, homeId)).toBe(0)
    expect(
      (await readLogs(request)).filter(
        (log) => log.locationId === homeId && log.itemId === CLOUD_ITEM_ID,
      ),
    ).toEqual([])

    // When a new location "Attic" is created and moved to the top
    const { createLocation: attic } = await gql<{
      createLocation: { id: string }
    }>(`mutation ($name: String!) { createLocation(name: $name) { id } }`, {
      name: 'Attic',
    })
    const before = await readLocations(page, request, baseURL)
    await gql(
      `mutation ($orderedIds: [ID!]!) { reorderLocations(orderedIds: $orderedIds) { id } }`,
      {
        orderedIds: [
          attic.id,
          ...before.map((l) => l.id).filter((id) => id !== attic.id),
        ],
      },
    )
    // Precondition: Attic really is the first location now. Without this, a
    // reorder that silently did nothing would leave Home first, and every
    // assertion below would pass against a "first location" rule too.
    const reordered = await readLocations(page, request, baseURL)
    expect(reordered.find((l) => l.isHome)?.id).toBe(attic.id)

    // And the backup is restored. Every row in it already exists, so the
    // conflict dialog opens and the strategy is chosen there.
    await settings.navigateTo()
    await settings.triggerImport(downloadPath)
    await expect(
      settings
        .getConflictDialog()
        .getByRole('heading', { name: 'Conflicts detected' }),
    ).toBeVisible()
    await settings.chooseConflictStrategy(strategy)
    await settings.waitForImportDone('cloud')

    // Then the household still has exactly four locations, and Attic kept
    // its own name
    const after = await readLocations(page, request, baseURL)
    expect(after.map((l) => l.name).sort()).toEqual(
      ['Attic', 'Fixture Cabin', 'Fixture Home', 'Fixture Office'].sort(),
    )
    expect(after.find((l) => l.id === attic.id)?.name).toBe('Attic')

    // And Home's stock row is back at Home with Home's numbers under
    // "Replace matches", and not re-created under "Skip conflicts". Attic
    // holds no stock for the item under either. `expect.poll` because these
    // read the server after the import's clicks.
    const expectedHomeStock =
      strategy === 'Replace matches'
        ? [FIXTURE_STOCK_BY_LOCATION.DEFAULT.packedQuantity]
        : []
    const stocksAt = async (locationId: string) =>
      (await readStocksForItem(page, request, baseURL, CLOUD_ITEM_ID))
        .filter((row) => row.locationId === locationId)
        .map((row) => row.packedQuantity)
    await expect.poll(() => stocksAt(homeId)).toEqual(expectedHomeStock)
    expect(await stocksAt(attic.id)).toEqual([])

    // And Home's cart item is back at Home, and Attic has none
    await expect.poll(() => cartCountAt(request, CLOUD_ITEM_ID, homeId)).toBe(1)
    expect(await cartCountAt(request, CLOUD_ITEM_ID, attic.id)).toBe(0)

    // And Home's log is back at Home, and no log sits at Attic
    await expect
      .poll(async () =>
        (await readLogs(request))
          .filter((log) => log.locationId === homeId)
          .map((log) => log.logKey),
      )
      .toEqual(['log.purchased'])
    const logs = await readLogs(request)
    expect(logs.filter((log) => log.locationId === attic.id)).toEqual([])
  })
}

// Catalog names plan, tasks W.5 and D.5. A cloud backup stores each name as
// a MAP, and since task D.5 a cloud import sends every map the file holds
// (`nameImportFields` in apps/web/src/lib/catalogNameBackup.ts), also for a
// row whose mirror is TW. The server mirrors the EN name first for a write
// with `names`; the screens read `names`, not the mirror.
test('user can export and re-import cloud items with both names, also an item whose mirror is TW', async ({
  page,
  request,
}) => {
  test.setTimeout(60000)
  const settings = new SettingsPage(page)
  const gql = makeGql(request)
  type Pair = { lang: string; value: string }
  type NamedItem = {
    id: string
    name: string
    names: Pair[]
    packageUnit: string | null
    packageUnitNames: Pair[]
  }
  const fields =
    'id name names { lang value } packageUnit packageUnitNames { lang value }'
  const createItem = `mutation ($input: CreateItemInput!) {
    createItem(input: $input) { ${fields} }
  }`

  // Given an item with both names and an EN mirror
  const eggs = await gql<{ createItem: NamedItem }>(createItem, {
    input: {
      name: 'Eggs',
      names: [
        { lang: 'en', value: 'Eggs' },
        { lang: 'tw', value: '雞蛋' },
      ],
      packageUnit: 'box',
      packageUnitNames: [
        { lang: 'en', value: 'box' },
        { lang: 'tw', value: '盒' },
      ],
    },
  })
  // And a TW user's item: both names, then saved as 牛奶 with `name` only, so
  // the server keeps the map and mirrors 牛奶
  const milk = await gql<{ createItem: NamedItem }>(createItem, {
    input: {
      name: 'Milk',
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
      ],
    },
  })
  await gql(
    `mutation ($id: ID!, $input: UpdateItemInput!) {
      updateItem(id: $id, input: $input) { id }
    }`,
    { id: milk.createItem.id, input: { name: '牛奶' } },
  )

  // When the data is exported through the UI
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await settings.navigateTo()
  const download = await settings.triggerExport()
  const downloadPath = await download.path()
  if (!downloadPath) throw new Error('Download path is null')

  // Then the file holds MAPS, not lists of pairs, and each row's own mirror
  const file = JSON.parse(fs.readFileSync(downloadPath, 'utf-8')) as {
    items: Array<Record<string, unknown>>
  }
  const fileItem = (id: string) => file.items.find((i) => i.id === id)
  expect(fileItem(eggs.createItem.id)?.names).toEqual({
    en: 'Eggs',
    tw: '雞蛋',
  })
  expect(fileItem(eggs.createItem.id)?.packageUnitNames).toEqual({
    en: 'box',
    tw: '盒',
  })
  expect(fileItem(milk.createItem.id)?.names).toEqual({
    en: 'Milk',
    tw: '牛奶',
  })
  expect(fileItem(milk.createItem.id)?.name).toBe('牛奶')

  // When all cloud data is cleared and the file is imported
  await cleanupCloudData(request)
  await forgetDeletedHousehold(page)
  await settings.navigateTo()
  await settings.triggerImport(downloadPath)
  await settings.waitForImportDone('cloud')

  // Then the items are read back through `names`
  const { items } = await gql<{ items: NamedItem[] }>(
    `query { items { ${fields} } }`,
  )
  const byId = new Map(items.map((i) => [i.id, i]))
  // The EN-mirrored item keeps both names and both unit names
  expect(byId.get(eggs.createItem.id)).toMatchObject({
    name: 'Eggs',
    names: [
      { lang: 'en', value: 'Eggs' },
      { lang: 'tw', value: '雞蛋' },
    ],
    packageUnit: 'box',
    packageUnitNames: [
      { lang: 'en', value: 'box' },
      { lang: 'tw', value: '盒' },
    ],
  })
  // The item whose mirror was TW comes back with BOTH names too. Until task
  // D.5 it was sent with `name` only and came back as { tw: '牛奶' }. Its
  // mirror is now the EN name (the server's rule for a write with `names`)
  expect(byId.get(milk.createItem.id)).toMatchObject({
    name: 'Milk',
    names: [
      { lang: 'en', value: 'Milk' },
      { lang: 'tw', value: '牛奶' },
    ],
  })
})

// Catalog templates plan PR N2, task N2.4 (design 10.14): a cloud backup
// carries the household's nutrient rows (never a built-in row), and a restore
// writes them back through `bulkCreateNutrientData`.
test('user can export and re-import cloud nutrients and effects', async ({
  page,
  request,
}) => {
  test.setTimeout(60000)
  const settings = new SettingsPage(page)
  const gql = makeGql(request)

  // Given an item, a household version, an own nutrient with an own link,
  // and two item nutrients.
  // The item's name must match NO template item. At app start
  // `useTemplateNutrientSync` (plan PR N3b) gives an item whose rows have an
  // amount the rows of its template item. The template's "Salmon" has no
  // nutrients, so with that name the sync removed both rows before the export.
  const item = await gql<{ createItem: { id: string } }>(
    `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`,
    { input: { name: 'Smoked Fish Spread' } },
  )
  const itemId = item.createItem.id
  await gql(
    `mutation ($input: ReferenceOverrideInput!) { setReferenceOverride(input: $input) { key } }`,
    {
      input: {
        kind: 'nutrient',
        key: 'omega-3',
        names: [{ lang: 'en', value: 'Fish fats' }],
      },
    },
  )
  const own = await gql<{ createNutrient: { ref: string } }>(
    `mutation ($input: NutrientInput!) { createNutrient(input: $input) { ref } }`,
    {
      input: {
        names: [{ lang: 'en', value: 'Smoke' }],
        description: 'Written by the household',
      },
    },
  )
  const ownRef = own.createNutrient.ref
  // An own nutrient and a household version no item uses: still household
  // data, so in the file and back after a restore (owner rule, 2026-12-13)
  const unused = await gql<{ createNutrient: { ref: string } }>(
    `mutation ($input: NutrientInput!) { createNutrient(input: $input) { ref } }`,
    { input: { names: [{ lang: 'en', value: 'Unused' }] } },
  )
  const unusedRef = unused.createNutrient.ref
  await gql(
    `mutation ($input: ReferenceOverrideInput!) { setReferenceOverride(input: $input) { key } }`,
    { input: { kind: 'nutrient', key: 'vitamin-c', description: 'Ours' } },
  )
  await gql(
    `mutation ($input: NutrientEffectInput!) { setNutrientEffect(input: $input) { ref } }`,
    {
      input: {
        nutrientRef: ownRef,
        effectRef: 'b:inflammation',
        direction: 'raises',
      },
    },
  )
  await gql(
    `mutation ($itemId: ID!, $nutrients: [ItemNutrientInput!]!) {
      setItemNutrients(itemId: $itemId, nutrients: $nutrients) { id }
    }`,
    {
      itemId,
      nutrients: [
        {
          nutrientRef: 'b:epa-dha',
          level: 'high',
          amount: 1.5,
          unit: 'g',
          basis: '100g',
        },
        { nutrientRef: ownRef },
      ],
    },
  )

  // When the data is exported through the UI
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await settings.navigateTo()
  const download = await settings.triggerExport()
  const downloadPath = await download.path()
  if (!downloadPath) throw new Error('Download path is null')

  // Then the file holds only the household's rows
  const file = JSON.parse(fs.readFileSync(downloadPath, 'utf-8')) as Record<
    string,
    Array<Record<string, unknown>>
  >
  expect(file.referenceOverrides?.map((r) => r.key).sort()).toEqual([
    'omega-3',
    'vitamin-c',
  ])
  expect(
    file.referenceOverrides?.find((r) => r.key === 'omega-3')?.names,
  ).toEqual({ en: 'Fish fats' })
  expect(file.nutrients?.map((r) => `h:${r.id}`).sort()).toEqual(
    [ownRef, unusedRef].sort(),
  )
  expect(file.nutrientEffects).toHaveLength(1)
  expect(file.itemNutrients?.map((r) => r.nutrientRef).sort()).toEqual(
    ['b:epa-dha', ownRef].sort(),
  )

  // When all cloud data is cleared and the file is imported
  await cleanupCloudData(request)
  await forgetDeletedHousehold(page)
  await settings.navigateTo()
  await settings.triggerImport(downloadPath)
  await settings.waitForImportDone('cloud')

  // Then the server holds every row again
  type ReadBack = {
    nutrients: Array<{
      ref: string
      origin: string
      names: Array<{ lang: string; value: string }>
      effects: Array<{ origin: string; effectRef: string; direction: string }>
    }>
    item: { nutrients: Array<{ nutrientRef: string; level: string }> } | null
  }
  const readBack = () =>
    gql<ReadBack>(
      `query ($id: ID!) {
        nutrients { ref origin names { lang value } effects { origin effectRef direction } }
        item(id: $id) { nutrients { nutrientRef level } }
      }`,
      { id: itemId },
    )
  await expect
    .poll(async () =>
      ((await readBack()).item?.nutrients ?? [])
        .map((n) => n.nutrientRef)
        .sort(),
    )
    .toEqual(['b:epa-dha', ownRef].sort())
  const back = await readBack()
  const omega3 = back.nutrients.find((n) => n.ref === 'b:omega-3')
  expect(omega3?.origin).toBe('household')
  expect(omega3?.names).toEqual([{ lang: 'en', value: 'Fish fats' }])
  const smoke = back.nutrients.find((n) => n.ref === ownRef)
  expect(smoke?.origin).toBe('own')
  expect(smoke?.effects).toEqual([
    { origin: 'own', effectRef: 'b:inflammation', direction: 'raises' },
  ])
  // The unused own nutrient and the vitamin C version are back too
  expect(back.nutrients.find((n) => n.ref === unusedRef)?.origin).toBe('own')
  expect(back.nutrients.find((n) => n.ref === 'b:vitamin-c')?.origin).toBe(
    'household',
  )
})

// Catalog templates plan PR M2b, task M2b.3: a cloud backup carries the
// rejected template name proposals, and a restore sends them back through
// `rejectNameProposals`.
test('user can export and re-import cloud rejected template name proposals', async ({
  page,
  request,
}) => {
  test.setTimeout(60000)
  const settings = new SettingsPage(page)
  const gql = makeGql(request)

  // Given an item with an EN name only, and its template proposal rejected
  const item = await gql<{ createItem: { id: string } }>(
    `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`,
    { input: { name: 'Milk' } },
  )
  const itemId = item.createItem.id
  await gql(
    `mutation ($p: [NameProposalInput!]!) { rejectNameProposals(proposals: $p) }`,
    {
      p: [
        {
          kind: 'item',
          targetId: itemId,
          field: 'names',
          lang: 'tw',
          text: '牛奶',
        },
      ],
    },
  )

  // When the data is exported through the UI
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await settings.navigateTo()
  const download = await settings.triggerExport()
  const downloadPath = await download.path()
  if (!downloadPath) throw new Error('Download path is null')

  // Then the file holds the rejection, with no id and no person
  const file = JSON.parse(fs.readFileSync(downloadPath, 'utf-8')) as Record<
    string,
    Array<Record<string, unknown>>
  >
  expect(
    file.nameProposalRejections?.map((r) => ({ ...r, rejectedAt: 'x' })),
  ).toEqual([
    {
      kind: 'item',
      targetId: itemId,
      field: 'names',
      lang: 'tw',
      text: '牛奶',
      rejectedAt: 'x',
    },
  ])

  // When all cloud data is cleared and the file is imported
  await cleanupCloudData(request)
  await forgetDeletedHousehold(page)
  await settings.navigateTo()
  await settings.triggerImport(downloadPath)
  await settings.waitForImportDone('cloud')

  // Then the server holds the rejection again
  await expect
    .poll(async () =>
      (
        await gql<{
          rejectedNameProposals: Array<{
            targetId: string
            lang: string
            text: string
          }>
        }>(`query { rejectedNameProposals { targetId lang text } }`)
      ).rejectedNameProposals.map((r) => `${r.targetId}:${r.lang}:${r.text}`),
    )
    .toEqual([`${itemId}:tw:牛奶`])
})
