import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL } from '../constants'
import { checkDialogA11y } from '../helpers/axe'
import { ensureCloudHomeLocation, seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { relocateCarts, splitInlineStock } from '../helpers/locationSeed'
import { PantryPage } from '../pages/PantryPage'
import { ShoppingPage } from '../pages/ShoppingPage'
import { makeGql } from '../utils/cloud'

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
  if (baseURL === CLOUD_WEB_URL) return
  // Local mode: clear IndexedDB, localStorage, and sessionStorage.
  // Navigate to the app origin so IndexedDB API is accessible, then clear all databases.
  // We must stay on the same origin to call indexedDB.databases().
  // Use onblocked to force-close any lingering connections before the delete proceeds.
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
          // If existing connections block deletion, the blocked event fires.
          // We resolve anyway since the app will be reset on next navigation.
          req.onblocked = () => {
            console.warn(
              `[afterEach] IndexedDB delete blocked for "${name}" — data may persist`,
            )
            resolve()
          }
        })
      }),
    )
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can see expiration badge updated after checkout without manual refresh', async ({
  page,
  request,
  baseURL,
}) => {
  const pantry = new PantryPage(page)
  const shopping = new ShoppingPage(page)

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud mode: seed "Test Yogurt" via GraphQL mutation (packedQuantity=0, no purchase history)
    const gql = makeGql(request)
    const { createItem: testItem } = await gql<{ createItem: { id: string } }>(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id }
      }`,
      {
        input: {
          name: 'Test Yogurt',
          expirationMode: 'days from purchase',
          estimatedDueDays: 7,
          expirationThreshold: 30,
        },
      },
    )
    expect(testItem.id).toBeDefined()

    // Stock it in the household's first location, "Home". Since cloud-locations PR 2
    // the cloud pantry reads `PantryData` and shows only items with an
    // `ItemStock` row HERE, and since PR 5 `CreateItemInput` does not even
    // DECLARE the five per-location state fields — sending one fails GraphQL
    // validation outright (`Field "packedQuantity" is not defined by type
    // "CreateItemInput"`), so the quantities below are the only place they can
    // go. The app itself never takes the create-only path:
    // `useCreateItem`'s cloud branch always follows the create with an
    // `upsertItemStock` (see apps/web/src/hooks/useItems.ts). This seed has to
    // do the same two steps to stand in for it.
    // Cloud has no default location since households H3a, so this is the
    // first location in the answer, the one the app opens on.
    const { id: defaultLocationId } = await ensureCloudHomeLocation(request)
    await gql(
      `mutation Upsert($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
        upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
      }`,
      {
        itemId: testItem.id,
        locationId: defaultLocationId,
        input: { packedQuantity: 0, targetQuantity: 1, refillThreshold: 1 },
      },
    )

    // Pantry: item is visible but no expiration badge (no purchase yet → no lastPurchaseDate)
    await pantry.navigateTo()
    await expect(pantry.getItemCard('Test Yogurt')).toBeVisible()
    await expect(page.getByText(/Expires in \d+ days/)).not.toBeVisible()

    // Shopping: add to cart and checkout
    await shopping.navigateTo()
    await shopping.navigateToVendorCart('no-vendor') // items with no vendor are in no-vendor cart
    await shopping.addItemToCart('Test Yogurt')
    await shopping.clickDone()
    await shopping.confirmCheckout()
  } else {
    // Local mode: navigate first so Dexie initialises the schema, then seed IndexedDB directly.
    await pantry.navigateTo()

    const itemId = 'expiry-test-item-1'
    const cartItemId = 'expiry-test-cart-item-1'
    // Permanent cart: ID = 'no-vendor' (the no-vendor permanent cart)

    // Seed item (packedQuantity=0, no inventory logs) + permanent no-vendor cart entry
    // so the item appears pre-checked in the shopping cart and can be checked out immediately.
    // No prior purchase history → no estimatedDueDate → badge is hidden before checkout.
    await page.evaluate(
      async ({ itemId, cartItemId }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('Player1Inventory')
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })

        // Resolve on transaction COMMIT, not on request success — request
        // success fires while the transaction is still open, and the
        // navigation that follows a seed can abort an open transaction and
        // silently discard its rows.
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

        const now = new Date()

        await put('items', {
          id: itemId,
          name: 'Test Yogurt',
          tagIds: [],
          targetUnit: 'package',
          targetQuantity: 1,
          refillThreshold: 1,
          packedQuantity: 0,
          unpackedQuantity: 0,
          consumeAmount: 1,
          expirationMode: 'days from purchase',
          estimatedDueDays: 7,
          expirationThreshold: 30,
          createdAt: now,
          updatedAt: now,
        })

        // Permanent no-vendor cart (cart ID = 'no-vendor')
        await put('shoppingCarts', { id: 'no-vendor' })

        // Cart item linking the item to the no-vendor permanent cart
        await put('cartItems', {
          id: cartItemId,
          cartId: 'no-vendor',
          itemId,
          quantity: 1,
        })
      },
      { itemId, cartItemId },
    )

    // Location PR D: migrate inline stock + raw-id carts to the new schema.
    await splitInlineStock(page)
    await relocateCarts(page)

    // Reload pantry after seeding so React Query fetches fresh data from the populated DB.
    await pantry.navigateTo()

    // Item is visible but no expiration badge (packedQuantity=0 → badge hidden)
    await expect(pantry.getItemCard('Test Yogurt')).toBeVisible()
    await expect(page.getByText(/Expires in \d+ days/)).not.toBeVisible()

    // Shopping: the item is pre-seeded into the active no-vendor cart
    await shopping.navigateTo()
    await shopping.navigateToVendorCart('no-vendor') // items with no vendor are in no-vendor cart
    const removeCheckbox = page.getByLabel('Remove Test Yogurt')
    await expect(removeCheckbox).toBeVisible()
    await shopping.clickDone()
    await shopping.confirmCheckout()
  }

  // After checkout, the vendor cart page navigates back to the shopping index
  await page.waitForURL(/\/shopping(\?|$)/)

  // After checkout, navigate to pantry WITHOUT refreshing the page
  await pantry.navigateTo()

  // The expiration badge should now show the updated state based on today's purchase.
  // New expiry = today + 7 days → "Expires in 7 days" (within expirationThreshold=30 → warning badge).
  // Before the fix: cache staleness caused lastPurchaseDate to remain null → badge hidden.
  // After the fix: cache is evicted/invalidated → fresh fetch → badge visible.
  await expect(page.getByText(/Expires in \d+ days/)).toBeVisible()
})

test('user can checkout items from shopping cart', async ({
  page,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'IndexedDB seeding not applicable in cloud mode',
  )
  const pantry = new PantryPage(page)
  const shopping = new ShoppingPage(page)

  // Given: item "Test Milk" exists with 0 packed quantity (default), no vendor
  await pantry.navigateTo()

  const itemId = 'checkout-milk-item-1'

  await page.evaluate(
    async ({ itemId }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      // Resolve on transaction COMMIT, not on request success — request
      // success fires while the transaction is still open, and the navigation
      // that follows a seed can abort an open transaction and silently discard
      // its rows.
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
      const now = new Date()
      await put('items', {
        id: itemId,
        name: 'Test Milk',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 4,
        refillThreshold: 2,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })
    },
    { itemId },
  )

  await splitInlineStock(page)
  await relocateCarts(page)

  // When: navigate to no-vendor cart (Test Milk has no vendor), add to cart, checkout
  await shopping.navigateToVendorCart('no-vendor')
  await shopping.addItemToCart('Test Milk')
  await shopping.clickDone()
  await shopping.confirmCheckout()

  // Then: checkout navigates back to the shopping index
  await page.waitForURL(/\/shopping(\?|$)/)

  // And: navigate to pantry and verify the item card is visible
  await pantry.navigateTo()
  const itemCard = pantry.getItemCard('Test Milk')
  await expect(itemCard).toBeVisible()
})

test('user can see vendor cart cards on the shopping page', async ({
  page,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'IndexedDB seeding not applicable in cloud mode',
  )
  const pantry = new PantryPage(page)
  const shopping = new ShoppingPage(page)

  // Given: items exist assigned to two different vendors
  // Seed via IndexedDB directly (same pattern as test 1 local mode)
  await pantry.navigateTo()

  const vendorAId = 'vendor-a-e2e'
  const vendorBId = 'vendor-b-e2e'

  await page.evaluate(
    async ({ vendorAId, vendorBId }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      // Resolve on transaction COMMIT, not on request success — request
      // success fires while the transaction is still open, and the navigation
      // that follows a seed can abort an open transaction and silently discard
      // its rows.
      const put = (store: string, record: object) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite')
          tx.objectStore(store).put(record)
          tx.oncomplete = () => resolve()
          tx.onerror = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction failed for "${store}"`),
            )
          tx.onabort = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction aborted for "${store}"`),
            )
        })
      const now = new Date()
      await put('vendors', {
        id: vendorAId,
        name: 'Costco E2E',
        createdAt: now,
        updatedAt: now,
      })
      await put('vendors', {
        id: vendorBId,
        name: 'iHerb E2E',
        createdAt: now,
        updatedAt: now,
      })
      await put('items', {
        id: 'item-a-e2e',
        name: 'Milk E2E',
        tagIds: [],
        vendorIds: [vendorAId],
        targetUnit: 'package',
        targetQuantity: 1,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })
      await put('items', {
        id: 'item-b-e2e',
        name: 'Vitamin C E2E',
        tagIds: [],
        vendorIds: [vendorBId],
        targetUnit: 'package',
        targetQuantity: 1,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })
    },
    { vendorAId, vendorBId },
  )

  await splitInlineStock(page)
  await relocateCarts(page)

  // When: navigate to shopping index
  await shopping.navigateTo()

  // Then: both vendor cart cards are visible
  await expect(shopping.getVendorCartCard('Costco E2E')).toBeVisible()
  await expect(shopping.getVendorCartCard('iHerb E2E')).toBeVisible()
})

/**
 * Seeds one vendor ("Nav Vendor E2E") with one item in its cart, in local
 * mode (IndexedDB). Used by the two cart Back tests below.
 */
async function seedNavVendorCart(page: Page): Promise<void> {
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  const vendorId = 'vendor-nav-e2e'
  await page.evaluate(
    async ({ vendorId }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      // Resolve on transaction COMMIT, not on request success — request
      // success fires while the transaction is still open, and the navigation
      // that follows a seed can abort an open transaction and silently discard
      // its rows.
      const put = (store: string, record: object) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite')
          tx.objectStore(store).put(record)
          tx.oncomplete = () => resolve()
          tx.onerror = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction failed for "${store}"`),
            )
          tx.onabort = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction aborted for "${store}"`),
            )
        })
      const now = new Date()
      await put('vendors', {
        id: vendorId,
        name: 'Nav Vendor E2E',
        createdAt: now,
        updatedAt: now,
      })
      await put('items', {
        id: 'item-nav-e2e',
        name: 'Nav Item E2E',
        tagIds: [],
        vendorIds: [vendorId],
        targetUnit: 'package',
        targetQuantity: 1,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })
    },
    { vendorId },
  )

  await splitInlineStock(page)
  await relocateCarts(page)
}

test('user sees what a cart search found nothing for, not a filter message', async ({
  page,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'IndexedDB seeding not applicable in cloud mode',
  )
  // Given a cart with one item, searched for a name nothing has
  await seedNavVendorCart(page)
  await page.goto('/shopping/vendor-nav-e2e?q=pizza')

  // Then the page names the search, and says nothing about filters
  await expect(page.getByText('Nothing matches “pizza”')).toBeVisible()
  await expect(
    page.getByText('No items match the current filters'),
  ).toHaveCount(0)

  // When the person presses Clear the search
  await page.getByRole('button', { name: 'Clear the search' }).click()

  // Then the item is listed again and the search is gone from the URL
  await expect(
    page.getByRole('heading', { name: 'Nav Item E2E' }),
  ).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(null)
})

test('user can navigate into a vendor cart and back to the list', async ({
  page,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'IndexedDB seeding not applicable in cloud mode',
  )
  const shopping = new ShoppingPage(page)

  await seedNavVendorCart(page)

  // Navigate to shopping index
  await shopping.navigateTo()
  await expect(shopping.getVendorCartCard('Nav Vendor E2E')).toBeVisible()

  // Click into the vendor cart
  await shopping.clickVendorCartCard('Nav Vendor E2E')
  await expect(page).toHaveURL(/\/shopping\/.+/)

  // The vendor name appears in the toolbar
  await expect(page.getByText('Nav Vendor E2E')).toBeVisible()

  // Go back to the list
  await shopping.clickBack()
  await expect(page).toHaveURL(/\/shopping(\?|$)/)
  await expect(shopping.getVendorCartCard('Nav Vendor E2E')).toBeVisible()
})

test('user goes Back from a cart to the Shopping list with the sort they chose', async ({
  page,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'IndexedDB seeding not applicable in cloud mode',
  )
  const shopping = new ShoppingPage(page)

  // Given one vendor cart, and the Shopping list sorted by name (A–Z).
  // "recent" is the Back fallback, so a Back that ignores the history would
  // land on sort=recent and fail.
  await seedNavVendorCart(page)
  await shopping.navigateTo()
  await expect(shopping.getVendorCartCard('Nav Vendor E2E')).toBeVisible()
  // The sort menu trigger shows the current sort, "Last purchased"
  // (src/routes/shopping/index.tsx, shopping.cartList.sort.*)
  await page.getByRole('button', { name: 'Last purchased' }).click()
  await page.getByRole('menuitem', { name: 'A–Z' }).click()
  await expect(page).toHaveURL(/sort=alpha/)

  // When the user opens the cart and presses Go back
  await shopping.clickVendorCartCard('Nav Vendor E2E')
  await expect(page).toHaveURL(/\/shopping\/.+/)
  await shopping.clickBack()

  // Then the Shopping list shows, still sorted by name
  expect(new URL(page.url()).pathname).toBe('/shopping')
  expect(new URL(page.url()).searchParams.get('sort')).toBe('alpha')
  await expect(page.getByRole('button', { name: 'A–Z' })).toBeVisible()
})

test('user can checkout from a vendor cart without affecting another vendor cart', async ({
  page,
  baseURL,
}) => {
  test.skip(
    baseURL === CLOUD_WEB_URL,
    'IndexedDB seeding not applicable in cloud mode',
  )
  const pantry = new PantryPage(page)
  const shopping = new ShoppingPage(page)

  await pantry.navigateTo()

  const vendorAId = 'vendor-checkout-a'
  const vendorBId = 'vendor-checkout-b'

  await page.evaluate(
    async ({ vendorAId, vendorBId }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      // Resolve on transaction COMMIT, not on request success — request
      // success fires while the transaction is still open, and the navigation
      // that follows a seed can abort an open transaction and silently discard
      // its rows.
      const put = (store: string, record: object) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite')
          tx.objectStore(store).put(record)
          tx.oncomplete = () => resolve()
          tx.onerror = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction failed for "${store}"`),
            )
          tx.onabort = () =>
            reject(
              tx.error ??
                new Error(`IndexedDB transaction aborted for "${store}"`),
            )
        })
      const now = new Date()
      await put('vendors', {
        id: vendorAId,
        name: 'Checkout Vendor A',
        createdAt: now,
        updatedAt: now,
      })
      await put('vendors', {
        id: vendorBId,
        name: 'Checkout Vendor B',
        createdAt: now,
        updatedAt: now,
      })
      await put('items', {
        id: 'checkout-item-a',
        name: 'Item A E2E',
        tagIds: [],
        vendorIds: [vendorAId],
        targetUnit: 'package',
        targetQuantity: 1,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })
      await put('items', {
        id: 'checkout-item-b',
        name: 'Item B E2E',
        tagIds: [],
        vendorIds: [vendorBId],
        targetUnit: 'package',
        targetQuantity: 1,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })
      // Pre-seed permanent vendor carts (cart ID = vendor ID) with items
      await put('shoppingCarts', { id: vendorAId })
      await put('shoppingCarts', { id: vendorBId })
      await put('cartItems', {
        id: 'ci-a-e2e',
        cartId: vendorAId,
        itemId: 'checkout-item-a',
        quantity: 1,
      })
      await put('cartItems', {
        id: 'ci-b-e2e',
        cartId: vendorBId,
        itemId: 'checkout-item-b',
        quantity: 1,
      })
    },
    { vendorAId, vendorBId },
  )

  await splitInlineStock(page)
  await relocateCarts(page)

  // Navigate to Vendor A's cart and checkout
  await shopping.navigateToVendorCart(vendorAId)
  await shopping.clickDone()
  await shopping.confirmCheckout()

  // After checkout: back on the index
  await page.waitForURL(/\/shopping(\?|$)/)

  // Vendor B's cart card is still visible (not affected by Vendor A checkout)
  await expect(shopping.getVendorCartCard('Checkout Vendor B')).toBeVisible()

  // Navigate to Vendor B's cart — item B is still there
  await shopping.navigateToVendorCart(vendorBId)
  await expect(page.getByLabel('Remove Item B E2E')).toBeVisible()
})

// Create a cloud item AND stock it at `locationId` — the two steps
// `useCreateItem`'s cloud branch performs (apps/web/src/hooks/useItems.ts).
// `createItem` alone creates a catalog row and no `ItemStock` row, so the item
// exists but is stocked nowhere and the pantry, the vendor cart page and the
// vendor card's count all leave it out.
//
// Every quantity belongs on `upsertItemStock`. Since cloud-locations PR 5
// `CreateItemInput` declares none of the five per-location state fields, so
// passing one here fails GraphQL validation and the whole seed throws.
async function createStockedItem(
  gql: ReturnType<typeof makeGql>,
  locationId: string,
  input: { name: string; vendorIds?: string[] },
): Promise<string> {
  const { createItem } = await gql<{ createItem: { id: string } }>(
    `mutation CreateItem($input: CreateItemInput!) { createItem(input: $input) { id } }`,
    { input },
  )
  await gql(
    `mutation Upsert($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
      upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
    }`,
    {
      itemId: createItem.id,
      locationId,
      input: { packedQuantity: 0, targetQuantity: 1, refillThreshold: 1 },
    },
  )
  return createItem.id
}

test.describe('cloud mode vendor carts', () => {
  test('user can see vendor cart cards (cloud mode)', async ({
    page,
    request,
    baseURL,
  }) => {
    test.skip(baseURL !== CLOUD_WEB_URL, 'cloud mode only')
    const shopping = new ShoppingPage(page)
    const gql = makeGql(request)

    // `createVendor(locationId:)` is `ID!` since cloud-locations PR 3b Task 4 —
    // the server pre-creates the vendor's cart AT that location, so the seed has
    // to name the one the app will be viewing.
    const home = await ensureCloudHomeLocation(request)
    const CREATE_VENDOR = `mutation CreateVendor($name: String!, $locationId: ID!) {
      createVendor(name: $name, locationId: $locationId) { id }
    }`
    const { createVendor: vendorA } = await gql<{
      createVendor: { id: string }
    }>(CREATE_VENDOR, { name: 'Cloud Vendor A', locationId: home.id })
    const { createVendor: vendorB } = await gql<{
      createVendor: { id: string }
    }>(CREATE_VENDOR, { name: 'Cloud Vendor B', locationId: home.id })
    // Two steps per item, exactly as `useCreateItem`'s cloud branch does: the
    // raw `createItem` mutation writes the Item's legacy inline columns and NO
    // stock row, and since cloud-locations PR 3b this page is scoped to items
    // stocked in the ACTIVE location — an item with no `ItemStock` row here is
    // not listed. See the sibling seed at the top of this file.
    await createStockedItem(gql, home.id, {
      name: 'Cloud Item A',
      vendorIds: [vendorA.id],
    })
    await createStockedItem(gql, home.id, {
      name: 'Cloud Item B',
      vendorIds: [vendorB.id],
    })

    await shopping.navigateTo()

    await expect(shopping.getVendorCartCard('Cloud Vendor A')).toBeVisible()
    await expect(shopping.getVendorCartCard('Cloud Vendor B')).toBeVisible()
  })

  test('user can checkout from vendor cart in cloud mode', async ({
    page,
    request,
    baseURL,
  }) => {
    test.skip(baseURL !== CLOUD_WEB_URL, 'cloud mode only')
    const shopping = new ShoppingPage(page)
    const gql = makeGql(request)

    // See the note on the sibling test: `locationId` is required since PR 3b.
    const home = await ensureCloudHomeLocation(request)
    const { createVendor: vendor } = await gql<{
      createVendor: { id: string }
    }>(
      `mutation CreateVendor($name: String!, $locationId: ID!) {
        createVendor(name: $name, locationId: $locationId) { id }
      }`,
      { name: 'Cloud Checkout Vendor', locationId: home.id },
    )
    await createStockedItem(gql, home.id, {
      name: 'Cloud Checkout Item',
      vendorIds: [vendor.id],
    })

    await shopping.navigateToVendorCart(vendor.id)
    await shopping.addItemToCart('Cloud Checkout Item')
    await shopping.clickDone()
    await shopping.confirmCheckout()

    await page.waitForURL(/\/shopping(\?|$)/)
  })
})

// ── The cart amount dialog (2026-11-25) ─────────────────────────────────────
//
// docs/features/shopping/2026-11-25-cart-amount-dialog-design.md. A cart row
// has ONE amount button that opens `CartAmountDialog`; ticking an item not in
// the cart adds 1 pack with no dialog (since 2026-11-30). Each Save is one
// request, so these tests
// read the amount back after a RELOAD: that is the stored amount, in IndexedDB
// (local) or Postgres (cloud), not the dialog's own state.
//
// Milk: target 4, 1 pack here.
// Eggs: target 2, nothing here.
const AMOUNT_VENDOR = 'vendor-amount-shop'
const AMOUNT_FIXTURE: Fixture = {
  locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
  vendors: [{ id: AMOUNT_VENDOR, name: 'Amount Shop' }],
  items: [
    { id: 'item-amount-milk', name: 'Amount Milk', vendorIds: [AMOUNT_VENDOR] },
    { id: 'item-amount-eggs', name: 'Amount Eggs', vendorIds: [AMOUNT_VENDOR] },
  ],
  stocks: [
    {
      itemId: 'item-amount-milk',
      location: 'HOME',
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 1,
    },
    {
      itemId: 'item-amount-eggs',
      location: 'HOME',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
    },
  ],
  shelves: [],
  recipes: [],
}

async function seedAmountFixture(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  if (baseURL === CLOUD_WEB_URL) await seedCloudFixture(request, AMOUNT_FIXTURE)
  else await seedLocalFixture(page, AMOUNT_FIXTURE)
}

test.describe('cart amount dialog', () => {
  test('user can tick an item to add 1 pack, then set 10 through the amount dialog', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given Amount Milk is not in the cart (target 4, 1 here)
    await seedAmountFixture(page, request, baseURL)
    const shopping = new ShoppingPage(page)
    await shopping.navigateToVendorCart(AMOUNT_VENDOR)

    // When the user ticks it, 1 pack is in the cart at once, with no dialog
    await shopping.addItemToCart('Amount Milk')
    await expect(shopping.getAmountDialog()).toHaveCount(0)
    await expect(shopping.getAmountButton('Amount Milk')).toHaveText('1')

    // And when the user opens the amount dialog, the + button has the focus
    await shopping.getAmountButton('Amount Milk').click()
    await expect(shopping.getIncreaseAmountButton()).toBeFocused()

    // And the user types 10 and presses Enter in the field
    await shopping.fillAmount(10)
    await shopping.getAmountField().press('Enter')
    await expect(shopping.getAmountDialog()).toBeHidden()

    // Then the row is in the cart with 10 pack, also after a reload. The
    // button shows only "10"; the unit is in its name
    await expect(shopping.getAmountButton('Amount Milk')).toHaveText('10')
    await expect(shopping.getAmountButton('Amount Milk')).toHaveAccessibleName(
      'Edit amount of Amount Milk: 10 pack',
    )
    await page.reload({ waitUntil: 'networkidle' })
    await expect(shopping.getAmountButton('Amount Milk')).toHaveText('10')
    await expect(
      page.getByRole('main').getByText('10 packs', { exact: true }),
    ).toBeVisible()
  })

  test('user can set an amount to 0, check out, and the 0 row stays in the cart', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given Amount Milk and Amount Eggs are in the cart
    await seedAmountFixture(page, request, baseURL)
    const shopping = new ShoppingPage(page)
    await shopping.navigateToVendorCart(AMOUNT_VENDOR)
    await shopping.addItemToCart('Amount Milk')
    await shopping.addItemToCart('Amount Eggs')

    // When the user sets Milk to 0, the dialog says what 0 means
    await shopping.getAmountButton('Amount Milk').click()
    await shopping.fillAmount(0)
    await expect(
      shopping
        .getAmountDialog()
        .getByText(/Amount 0 keeps the item in the cart/),
    ).toBeVisible()
    await shopping.saveAmount()
    await expect(shopping.getAmountButton('Amount Milk')).toHaveText('0')

    // And checks out
    await shopping.clickDone()
    await shopping.confirmCheckout()
    await page.waitForURL(/\/shopping(\?|$)/)

    // Then, back in the cart, Milk is still in it with 0, and Eggs was bought
    await shopping.navigateToVendorCart(AMOUNT_VENDOR)
    await expect(page.getByLabel('Add Amount Eggs')).toBeVisible()
    await expect(page.getByLabel('Remove Amount Milk')).toBeChecked()
    await expect(shopping.getAmountButton('Amount Milk')).toHaveText('0')
  })

  for (const dark of [false, true]) {
    test(`user can use the amount dialog without accessibility violations${dark ? ' in dark mode' : ''}`, async ({
      page,
      request,
      baseURL,
    }) => {
      // A seed, a tick and two axe scans: on the Neon test branch this can
      // pass the 30 s default (release R1 checkpoint run, 2026-12-26)
      test.setTimeout(60_000)
      if (dark) {
        await page.addInitScript(() => {
          localStorage.setItem('theme-preference', 'dark')
        })
      }
      // Given Amount Milk is in the cart
      await seedAmountFixture(page, request, baseURL)
      const shopping = new ShoppingPage(page)
      await shopping.navigateToVendorCart(AMOUNT_VENDOR)
      await shopping.addItemToCart('Amount Milk')
      if (dark)
        await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/)

      // When the user opens the amount dialog and sets 0, so the note shows
      await shopping.getAmountButton('Amount Milk').click()
      await shopping.fillAmount(0)
      await expect(
        shopping
          .getAmountDialog()
          .getByText(/Amount 0 keeps the item in the cart/),
      ).toBeVisible()

      // Then the dialog passes the WCAG AA scan
      await injectAxe(page)
      await checkDialogA11y(page, '[role="dialog"]')
    })
  }
})
