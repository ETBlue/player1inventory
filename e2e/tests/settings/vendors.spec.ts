import { expect, type Page, test } from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../../constants'
import { AXE_OPTIONS } from '../../helpers/axe'
import { cleanupCloudData } from '../../helpers/cloudTeardown'
import { addHouseholdMember } from '../../helpers/cloudUsers'
import { splitInlineStock } from '../../helpers/locationSeed'
import { expectSaveDone } from '../../helpers/saveDone'
import { newUserContext } from '../../helpers/userContext'
import { ItemPage } from '../../pages/ItemPage'
import { LinksField } from '../../pages/LinksField'
import { PantryPage } from '../../pages/PantryPage'
import { VendorsPage } from '../../pages/settings/VendorsPage'

// Seed a vendor directly into IndexedDB (local mode setup)
async function seedVendor(page: Page, name: string): Promise<string> {
  const vendorId = crypto.randomUUID()
  const now = new Date().toISOString()

  await page.goto('/')
  await page.evaluate(
    async ({ vendorId, name, now }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('vendors', 'readwrite')
        const req = tx.objectStore('vendors').put({
          id: vendorId,
          name,
          createdAt: new Date(now),
        })
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    },
    { vendorId, name, now },
  )

  return vendorId
}

// A vendor "Test Shop" and an item "Test Mango" WITHOUT the vendor, in
// either mode. Answers the vendor id.
async function seedShopAndMango(
  page: Page,
  baseURL: string | undefined,
): Promise<string> {
  const vendorsPage = new VendorsPage(page)
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  let vendorId: string
  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: create vendor via UI, then create item without assigning vendor
    await vendorsPage.navigateTo()
    await vendorsPage.clickNewVendor()
    await vendorsPage.fillVendorName('Test Shop')
    await vendorsPage.clickSave()
    await page.waitForURL(/\/settings\/household\/vendors\/(?!new)[^/]/)
    vendorId = new URL(page.url()).pathname.split('/')[4] ?? ''

    // Create item via pantry UI (vendor not assigned)
    await pantry.navigateTo()
    await pantry.clickAddItem()
    await item.fillName('Test Mango')
    await item.save()
  } else {
    // Local: seed vendor and item (without vendor) directly into IndexedDB
    vendorId = await seedVendor(page, 'Test Shop')
    // Item seeded without any vendorIds
    await page.goto('/')
    await page.evaluate(
      async ({ name, now }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('Player1Inventory')
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('items', 'readwrite')
          const req = tx.objectStore('items').put({
            id: crypto.randomUUID(),
            name,
            tagIds: [],
            vendorIds: [],
            targetUnit: 'package',
            targetQuantity: 0,
            refillThreshold: 0,
            packedQuantity: 0,
            unpackedQuantity: 0,
            consumeAmount: 0,
            createdAt: new Date(now),
            updatedAt: new Date(now),
          })
          req.onsuccess = () => resolve()
          req.onerror = () => reject(req.error)
        })
      },
      { name: 'Test Mango', now: new Date().toISOString() },
    )
    // Stock the inline-seeded item in the default location so it shows in the
    // location-scoped pantry (PR D).
    await splitInlineStock(page)
  }
  return vendorId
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

test('user can create a vendor', async ({ page }) => {
  const vendorsPage = new VendorsPage(page)

  // Given: the vendors settings page is empty
  await vendorsPage.navigateTo()

  // When: user clicks "New Vendor", fills the name, and saves
  await vendorsPage.clickNewVendor()
  await vendorsPage.fillVendorName('Costco')
  await vendorsPage.clickSave()

  // Wait for navigation to vendor detail page (post-save redirect — not /new)
  await page.waitForURL(/\/settings\/household\/vendors\/(?!new)[^/]/)

  // Then: navigating back to vendor list shows "Costco"
  await vendorsPage.navigateTo()
  await expect(vendorsPage.getVendorCard('Costco')).toBeVisible()
})

test('user can delete a vendor', async ({ page, baseURL }) => {
  const vendorsPage = new VendorsPage(page)

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: create via UI
    await vendorsPage.navigateTo()
    await vendorsPage.clickNewVendor()
    await vendorsPage.fillVendorName('Walmart')
    await vendorsPage.clickSave()
    await page.waitForURL(/\/settings\/household\/vendors\/(?!new)[^/]/)
    await vendorsPage.navigateTo()
  } else {
    // Local: seed via IndexedDB and navigate
    await seedVendor(page, 'Walmart')
    await vendorsPage.navigateTo()
  }

  await expect(vendorsPage.getVendorCard('Walmart')).toBeVisible()

  // When: user clicks the delete button and confirms
  await vendorsPage.clickDeleteVendor('Walmart')
  await vendorsPage.confirmDelete()

  // Then: "Walmart" is gone from the list
  await expect(vendorsPage.getVendorCard('Walmart')).not.toBeVisible()
})

test.describe('vendor item count after vendor assignment', () => {
  test('vendor item count updates after vendor is assigned to an item', async ({
    page,
    baseURL,
  }) => {
    const vendorsPage = new VendorsPage(page)
    const pantry = new PantryPage(page)
    const item = new ItemPage(page)

    // Given: a vendor "Test Shop" exists and an item "Test Mango" exists WITHOUT the vendor
    await seedShopAndMango(page, baseURL)

    // First: navigate to vendors list to prime the TanStack Query cache with count=0
    await vendorsPage.navigateTo()
    // Confirm count is 0 (dialog says "No items are assigned to…")
    await vendorsPage.clickDeleteVendor('Test Shop')
    await expect(vendorsPage.getDeleteDialog()).toContainText(
      'No items are assigned to',
    )
    await vendorsPage.cancelDeleteDialog()

    // When: navigate to the item's vendors tab and assign the vendor
    await pantry.navigateTo()
    await pantry.getItemCard('Test Mango').click()
    await item.navigateToTab('vendors')

    // Toggle the "Test Shop" badge to assign it (initially unselected)
    await page
      .getByRole('button', { name: /test shop/i, pressed: false })
      .click()
    await expect(
      page.getByRole('button', { name: /test shop/i, pressed: true }),
    ).toBeVisible()
    // A press changes only the screen; the top bar Save writes the vendor
    await item.saveRelations()

    // Then: navigate to settings vendors page — the cached count must have been invalidated
    // and reflect the assignment (count=1), not the stale count=0
    await vendorsPage.navigateTo()

    // Click delete to open dialog and verify the count reflects the assignment
    // Dialog description: '"Test Shop" will be removed from 1 item.'
    // (src/i18n/locales/en.json: settings.vendors.deleteWithItems_one)
    await vendorsPage.clickDeleteVendor('Test Shop')
    await expect(vendorsPage.getDeleteDialog()).toContainText(
      'will be removed from 1 item',
    )

    // Cancel — do not delete
    await vendorsPage.cancelDeleteDialog()
  })
})

// The vendor Items tab saves with the top bar Save, not on each tick
// (location items tab plan, task W3.2). In cloud this is `setVendorItems`
// on real SQL.
test('user can give a vendor to an item with one Save on the Items tab', async ({
  page,
  baseURL,
}) => {
  // Given: "Test Shop" and "Test Mango" without the vendor
  const vendorId = await seedShopAndMango(page, baseURL)
  const vendorsPage = new VendorsPage(page)

  // When: the user ticks Test Mango on the vendor's Items tab
  await page.goto(`/settings/household/vendors/${vendorId}/items`)
  // aria-label "Add {name}" (src/components/item/ItemCard/ItemCard.tsx)
  await page.getByLabel('Add Test Mango').click()
  await expect(page.getByLabel('Remove Test Mango')).toBeChecked()

  // And presses the top bar Save (TopBarSaveButton, aria-label "Save")
  await page.getByRole('button', { name: 'Save' }).click()
  await expectSaveDone(page)

  // Then: a fresh load shows the item ticked
  await page.reload()
  await expect(page.getByLabel('Remove Test Mango')).toBeChecked()

  // And: the vendor list counts 1 item
  await vendorsPage.navigateTo()
  await vendorsPage.clickDeleteVendor('Test Shop')
  await expect(vendorsPage.getDeleteDialog()).toContainText(
    'will be removed from 1 item',
  )
  await vendorsPage.cancelDeleteDialog()
})

test.describe('vendor item count after item deletion', () => {
  test('vendor item count updates after item is deleted', async ({
    page,
    baseURL,
  }) => {
    const vendorsPage = new VendorsPage(page)
    const pantry = new PantryPage(page)
    const item = new ItemPage(page)

    // Given: a vendor "Test Market" exists and an item "Test Carrot" is assigned to it
    if (baseURL === CLOUD_WEB_URL) {
      // Cloud: create vendor via UI, then create item and assign vendor via item vendors tab
      await vendorsPage.navigateTo()
      await vendorsPage.clickNewVendor()
      await vendorsPage.fillVendorName('Test Market')
      await vendorsPage.clickSave()
      await page.waitForURL(/\/settings\/household\/vendors\/(?!new)[^/]/)

      // Create item via pantry UI
      await pantry.navigateTo()
      await pantry.clickAddItem()
      await item.fillName('Test Carrot')
      await item.save()

      // Assign vendor from item vendors tab
      await item.navigateToTab('vendors')
      // Toggle the "Test Market" badge to assign it (initially unselected)
      await page
        .getByRole('button', { name: /test market/i, pressed: false })
        .click()
      await expect(
        page.getByRole('button', { name: /test market/i, pressed: true }),
      ).toBeVisible()
      // A press changes only the screen; the top bar Save writes the vendor
      await item.saveRelations()
    } else {
      // Local: seed vendor, then seed item with vendor already assigned
      const vendorId = await seedVendor(page, 'Test Market')
      await seedItemWithVendor(page, 'Test Carrot', vendorId)
      // Stock the inline-seeded item in the default location so it shows in the
      // location-scoped pantry (PR D).
      await splitInlineStock(page)

      // Navigate to pantry so TanStack Query cache is populated
      await pantry.navigateTo()
    }

    // When: navigate to settings vendors page and check the item count for "Test Market"
    await vendorsPage.navigateTo()

    // Click the delete button to open the dialog and read the count from the description
    // Dialog description says: '"Test Market" will be removed from 1 item.'
    // (src/i18n/locales/en.json: settings.vendors.deleteWithItems_one)
    await vendorsPage.clickDeleteVendor('Test Market')
    await expect(vendorsPage.getDeleteDialog()).toContainText(
      'will be removed from 1 item',
    )

    // Cancel so we don't delete the vendor
    await vendorsPage.cancelDeleteDialog()

    // Then: navigate to the item and delete it
    await pantry.navigateTo()
    await pantry.getItemCard('Test Carrot').click()
    await item.delete()

    // And: navigate back to settings vendors page and verify the count is now 0
    await vendorsPage.navigateTo()

    // Click delete again to check the updated count in the dialog
    await vendorsPage.clickDeleteVendor('Test Market')
    // Dialog now says: 'No items are assigned to "Test Market".'
    // (src/i18n/locales/en.json: settings.vendors.deleteNoItems)
    await expect(vendorsPage.getDeleteDialog()).toContainText(
      'No items are assigned to',
    )

    // Cancel — do not actually delete
    await vendorsPage.cancelDeleteDialog()
  })
})

// Seed an item with a vendor directly into IndexedDB (local mode only)
async function seedItemWithVendor(
  page: Page,
  name: string,
  vendorId: string,
): Promise<string> {
  const itemId = crypto.randomUUID()
  const now = new Date().toISOString()

  await page.evaluate(
    async ({ itemId, name, vendorId, now }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('items', 'readwrite')
        const req = tx.objectStore('items').put({
          id: itemId,
          name,
          tagIds: [],
          vendorIds: [vendorId],
          targetUnit: 'package',
          targetQuantity: 0,
          refillThreshold: 0,
          packedQuantity: 0,
          unpackedQuantity: 0,
          consumeAmount: 0,
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    },
    { itemId, name, vendorId, now },
  )

  return itemId
}

// Issue #540: the vendor Info tab has its Save in the top bar, Enter in the
// name field saves too, and the page stays after a save.
test('user can rename a vendor with Save in the top bar and with Enter', async ({
  page,
  baseURL,
}) => {
  const vendorsPage = new VendorsPage(page)
  let vendorId: string
  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: create the vendor in the UI; the dialog opens its page
    await vendorsPage.navigateTo()
    await vendorsPage.clickNewVendor()
    await vendorsPage.fillVendorName('Costco')
    await vendorsPage.clickSave()
    await page.waitForURL(/\/settings\/household\/vendors\/(?!new)[^/]/)
    vendorId =
      new URL(page.url()).pathname.split('/').filter(Boolean).pop() ?? ''
  } else {
    vendorId = await seedVendor(page, 'Costco')
  }

  // Given: the vendor's Info tab
  await page.goto(`/settings/household/vendors/${vendorId}`)
  const name = page.getByLabel('Name', { exact: true })
  await expect(name).toHaveValue('Costco')
  const save = page.getByRole('button', { name: 'Save' })
  // Save is off and not spinning, in one check (helpers/saveDone.ts)
  await expectSaveDone(page)

  // When: the user renames it and presses the top bar Save
  await name.fill('Costco Qx')
  await expect(save).toBeEnabled()
  await save.click()

  // Then: the page stays, and Save is off again
  await expectSaveDone(page)
  expect(new URL(page.url()).pathname).toContain(vendorId)

  // When: the user renames it again and presses Enter in the name field
  await name.fill('Costco Qy')
  await expect(save).toBeEnabled()
  await name.press('Enter')
  await expectSaveDone(page)

  // Then: a fresh load shows the last name
  await page.goto(`/settings/household/vendors/${vendorId}`)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(
    'Costco Qy',
  )
})

// Catalog templates plan PR L2: a vendor has links, each with a kind (design
// 5.1). In cloud the first run of `updateVendor(links:)` from the web.
test('user can save one vendor link of each kind', async ({
  page,
  baseURL,
}) => {
  const vendorsPage = new VendorsPage(page)
  const links = new LinksField(page)
  let vendorId: string
  if (baseURL === CLOUD_WEB_URL) {
    await vendorsPage.navigateTo()
    await vendorsPage.clickNewVendor()
    await vendorsPage.fillVendorName('Costco')
    await vendorsPage.clickSave()
    await page.waitForURL(/\/settings\/household\/vendors\/(?!new)[^/]/)
    vendorId =
      new URL(page.url()).pathname.split('/').filter(Boolean).pop() ?? ''
  } else {
    vendorId = await seedVendor(page, 'Costco')
  }

  // Given: the vendor's Info tab, with no link yet
  await page.goto(`/settings/household/vendors/${vendorId}`)
  await expect(links.getField().getByText('No links yet.')).toBeVisible()

  // When: the user adds one link per kind, in an order that differs from the
  // order of the kinds in the dropdown, and saves
  await links.addLink(1, 'https://www.costco.com.tw/store-finder', 'Store list')
  await links.addLink(2, 'https://www.costco.com.tw/', 'Website')
  await links.addLink(3, 'https://www.costco.com.tw/c/hot-buys', 'Online shop')
  // and makes the website link Custom with a title (plan PRs L2c, L2d)
  await links.setCustomTitle(2, 'Taiwan site')
  await page.getByRole('button', { name: 'Save' }).click()
  await expectSaveDone(page)

  // Then: a fresh load shows the three links, in order, each with its kind
  await page.goto(`/settings/household/vendors/${vendorId}`)
  await expect(links.getLinkInput(1)).toHaveValue(
    'https://www.costco.com.tw/store-finder',
  )
  await expect(links.getKindSelect(1)).toHaveText('Store list')
  await expect(links.getKindSelect(2)).toHaveText('Custom')
  await expect(links.getLinkInput(3)).toHaveValue(
    'https://www.costco.com.tw/c/hot-buys',
  )
  await expect(links.getKindSelect(3)).toHaveText('Online shop')
  // And the website link's title, and no title on the others
  await expect(links.getTitleInput(2)).toHaveValue('Taiwan site')
  await expect(links.getTitleInput(1)).toHaveCount(0)
  await expect(links.getTitleInput(3)).toHaveCount(0)

  // When: the user renames the vendor only, and saves (the links are not sent)
  await page.getByLabel('Name', { exact: true }).fill('Costco TW')
  await page.getByRole('button', { name: 'Save' }).click()
  await expectSaveDone(page)

  // Then: the title is still there after a fresh load
  await page.goto(`/settings/household/vendors/${vendorId}`)
  await expect(links.getTitleInput(2)).toHaveValue('Taiwan site')
})

// Owner review of #620 (plan PR L2d), and of #664 (round 2): a household
// member sees each link as its title (or kind), a real link that opens in a
// new tab, with no text box and no separate Open button. The address is not
// shown as text, so a long one cannot make a 390 px phone scroll sideways.
// Cloud only: local mode has no roles.
const LINKS_MEMBER = `${E2E_SECOND_USER_ID}-vendor-links-member`
const LONG_URL =
  'https://www.costco.com.tw/c/hot-buys/weekly-offers-for-members-only?region=north&sort=price-asc'

test('user who is a household member sees vendor links as real links', async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'roles exist in cloud mode only')
  await cleanupCloudData(request, [E2E_USER_ID, LINKS_MEMBER])
  const vendorsPage = new VendorsPage(page)
  const links = new LinksField(page)

  // Given: the owner's vendor with a Custom website link and a long shop link
  await vendorsPage.navigateTo()
  await vendorsPage.clickNewVendor()
  await vendorsPage.fillVendorName('Costco')
  await vendorsPage.clickSave()
  await page.waitForURL(/\/settings\/household\/vendors\/(?!new)[^/]/)
  const vendorId =
    new URL(page.url()).pathname.split('/').filter(Boolean).pop() ?? ''
  await links.addLink(1, 'https://www.costco.com.tw/', 'Website')
  await links.setCustomTitle(1, 'Taiwan site')
  await links.addLink(2, LONG_URL, 'Online shop')
  await page.getByRole('button', { name: 'Save' }).click()
  await expectSaveDone(page)

  // And: a household member, added BEFORE their first request (else 409)
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: LINKS_MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const context = await newUserContext(browser, LINKS_MEMBER)
  try {
    const member = await context.newPage()
    await member.setViewportSize({ width: 390, height: 844 })

    // When: the member opens the vendor page
    await member.goto(`/settings/household/vendors/${vendorId}`)

    // Then: each title (or kind) is a real link that opens in a new tab
    const site = member.getByRole('link', {
      name: 'Taiwan site (opens in a new tab)',
      exact: true,
    })
    await expect(site).toBeVisible()
    await expect(site).toHaveAttribute('target', '_blank')
    await expect(site).toHaveAttribute('rel', 'noopener noreferrer')
    const shop = member.getByRole('link', {
      name: 'Online shop (opens in a new tab)',
      exact: true,
    })
    await expect(shop).toBeVisible()
    await expect(shop).toHaveAttribute('href', LONG_URL)
    // And: no address shows as text
    await expect(member.getByText(LONG_URL)).toHaveCount(0)
    // And: there is no address text box and no Open icon button
    await expect(
      member.getByRole('textbox', { name: /URL of link/ }),
    ).toHaveCount(0)
    await expect(member.getByRole('link', { name: /^Open / })).toHaveCount(0)
    // And: the long address wraps, so the page does not scroll sideways
    const overflow = await member.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
    // And: no accessibility violations (a11y.spec.ts does not run in cloud)
    await injectAxe(member)
    await checkA11y(member, undefined, AXE_OPTIONS)
  } finally {
    await context.close()
  }
})
