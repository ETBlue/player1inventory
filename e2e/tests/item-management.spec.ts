import { expect, test } from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { AddItemDialog } from '../pages/AddItemDialog'
import { ItemPage } from '../pages/ItemPage'
import { LinksField } from '../pages/LinksField'
import { PantryPage } from '../pages/PantryPage'
import { SettingsPage } from '../pages/SettingsPage'

// Two links of different sources, the Wikidata one second (catalog templates
// plan PR L2), so "the first link" and "the Wikidata link" differ
const FDC_URL = 'https://fdc.nal.usda.gov/food-details/746782/nutrients'
const WIKIDATA_URL = 'https://www.wikidata.org/wiki/Q8495'

// Prevent empty-data redirect to /onboarding so tests can navigate freely.
test.beforeEach(async ({ page, request, baseURL }) => {
  // Cloud mode: start from a clean account. The cleanup runs here only, not
  // in afterEach (E2E speed plan, decision D7).
  if (baseURL === CLOUD_WEB_URL) await cleanupCloudData(request)
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
})

test.afterEach(async ({ page, baseURL }) => {
  // Cloud mode: nothing to clean here. Each test cleans up in its own
  // beforeEach (E2E speed plan, decision D7).
  if (baseURL !== CLOUD_WEB_URL) {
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
  }
})

test('user can create an item', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given user is on the pantry page
  await pantry.navigateTo()

  // When user creates a new item
  await pantry.clickAddItem()
  await item.fillName('Test Milk')
  // save() waits for navigation to /items/:id — verifies the app redirects after create
  await item.save()

  // Then it lands on the Info tab already valid: Amount per Consume defaults to
  // 1 in BOTH modes (designer ruling 2026-08-24), so there is no validation to
  // clear before the item can be edited and saved again
  await expect(item.getConsumeAmountInput()).toHaveValue('1')
  // `exact: true` is load-bearing. The validation error is its own <p>, rendered
  // by Input's `error` prop (src/components/ui/input.tsx) and reading exactly
  // "Must be greater than 0." (ItemForm.tsx:335). The always-visible helper
  // paragraph under the same field ends with that same sentence — "Amount
  // added/removed per +/- button click. Must be greater than 0."
  // (ItemForm.tsx:470) — so a substring match hits the helper and the assertion
  // can never fail. `exact` compares an element's ENTIRE trimmed text, which the
  // longer helper string can never equal.
  await expect(
    page.getByText('Must be greater than 0.', { exact: true }),
  ).toHaveCount(0)

  // And the item appears in the pantry list
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Test Milk')).toBeVisible()
})

test('user who types an item name in full width is offered the item, not Create', async ({
  page,
}) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  const addItem = new AddItemDialog(page)

  // Given an item Milk
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Milk')
  await item.save()
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Milk')).toBeVisible()

  // When the person opens Add Item and types the name in full width, with a
  // space at the end (a Zhuyin keyboard in full-width mode)
  await pantry.clickAddItem()
  await addItem.getNameInput().fill('ｍｉｌｋ ')

  // Then Milk is listed and no Create is offered (design guide, Patterns ›
  // Search: the exact match folds width like the search)
  await expect(
    addItem.getDialog().getByRole('option', { name: /Milk/ }),
  ).toBeVisible()
  await expect(
    addItem.getDialog().getByRole('option', { name: /^Create/ }),
  ).toHaveCount(0)
})

test('user can view item details after navigating from pantry', async ({
  page,
}) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given an item exists
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Detail Item')
  await item.save()

  // When user navigates to pantry and clicks the item card
  await pantry.navigateTo()
  await pantry.getItemCard('Detail Item').click()

  // Then the item detail page loads correctly (not "Item not found")
  await expect(page.getByText('Item not found')).not.toBeVisible()
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible()
})

test('user can edit an item name', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given an existing item
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Edit Me')
  await item.save()

  // When user navigates back and reopens the item to edit it
  await pantry.navigateTo()
  await pantry.getItemCard('Edit Me').click()
  await item.fillName('Edited Name')
  await item.saveExisting()

  // Then the updated name appears in the pantry
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Edited Name')).toBeVisible()
  await expect(pantry.getItemCard('Edit Me')).not.toBeVisible()
})

// Since 2026-11-25 Save is in the item page's top bar, OUTSIDE the <form>
// (owner decision; ItemForm's `submitSlot`). It is linked to the form by the
// HTML `form` attribute, so Enter in a field must still submit: a browser
// uses the first submit button whose form owner is the form. jsdom's
// user-event looks for the button INSIDE the form only, so no unit test can
// check this; this one does, in a real browser.
test('user can save the Info tab by pressing Enter', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given an item on its Info tab
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Enter Item')
  await item.save()

  // And Save is in the top bar, not in the form
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeVisible()
  await expect(
    page.locator('form').getByRole('button', { name: 'Save', exact: true }),
  ).toHaveCount(0)

  // When the user renames it and presses Enter in the name field
  await item.fillName('Entered Name')
  await page.getByLabel('Name', { exact: true }).press('Enter')

  // Then it saves and stays on the page
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled()
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Entered Name')).toBeVisible()
})

// The description (`note` until notes PR 6) and the links run in BOTH projects since
// 2026-10-08 (issue #335). The links were one `wikidataUrl` field until catalog templates
// plan PR L2, which made them a list (`LinksField`): the web sends `links`, and the
// server writes the `wikidataUrl` mirror itself.
test('user can persist a description and two links on the Info tab', async ({
  page,
}) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  const links = new LinksField(page)

  // Given a new item (lands on the Info tab /items/$id after create)
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Info Fields Item')
  await item.save()
  const itemId = item.getCurrentItemId()

  // When user fills the description, adds a FoodData Central link and a
  // Wikidata link, and saves
  const description = 'Buy the 1L carton; lactose-free preferred.'
  await item.fillDescription(description)
  await links.addLink(1, FDC_URL)
  await links.addLink(2, WIKIDATA_URL)
  // and makes the first link Custom with a title (plan PRs L2c, L2d)
  await links.setCustomTitle(1, 'Whole milk, per 100 g')
  await item.saveExisting()

  // Then reopening the Info tab shows the description and both links, in order
  await page.goto(`/items/${itemId}`)
  await expect(item.getDescriptionInput()).toHaveValue(description)
  await expect(links.getLinkInput(1)).toHaveValue(FDC_URL)
  await expect(links.getLinkInput(2)).toHaveValue(WIKIDATA_URL)
  // And link 1 is Custom with its title; link 2 has none
  await expect(links.getKindSelect(1)).toHaveText('Custom')
  await expect(links.getTitleInput(1)).toHaveValue('Whole milk, per 100 g')
  await expect(links.getTitleInput(2)).toHaveCount(0)
  // And link 2's kind is read from its address
  await expect(links.getKindSelect(2)).toHaveText('Wikidata')
  // And the Open icons are named by the title and by the source
  await expect(
    page.getByRole('link', { name: 'Open Whole milk, per 100 g' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open Wikidata' })).toBeVisible()
})

// Plan PR L2c: until then the cloud documents did not select `title`, so a
// Save that changed another field and sent the list back lost every stored
// title. This saves a title, then changes the description only and removes
// the OTHER link, so the list is sent again, and reads the title back.
test('a save of another field keeps a stored link title', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  const links = new LinksField(page)

  // Given an item with a titled link and an untitled one, saved
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Titled Link Item')
  await item.save()
  const itemId = item.getCurrentItemId()
  await links.addLink(1, FDC_URL)
  await links.addLink(2, WIKIDATA_URL)
  await links.setCustomTitle(1, 'Label photo')
  await item.saveExisting()

  // When, after a fresh load, the user changes the description and saves
  await page.goto(`/items/${itemId}`)
  await expect(links.getTitleInput(1)).toHaveValue('Label photo')
  await item.fillDescription('Only the description changed')
  await item.saveExisting()

  // And, after another fresh load, removes the other link and saves
  await page.goto(`/items/${itemId}`)
  await expect(item.getDescriptionInput()).toHaveValue(
    'Only the description changed',
  )
  await links.removeLink(2)
  await item.saveExisting()

  // Then the title is still there
  await page.goto(`/items/${itemId}`)
  await expect(links.getLinkInput(1)).toHaveValue(FDC_URL)
  await expect(links.getTitleInput(1)).toHaveValue('Label photo')
  await expect(links.getLinkInput(2)).toHaveCount(0)
})

// CLEARING is a separate path from filling, and it was separately broken (issue #335).
// `toUpdateItemInput` (hooks/useItems.ts) turns an emptied description into an explicit
// `null`; an emptied link list is sent as `[]`. The test above fills and reads back, so
// it passes with or without either rule — only this test can fail on them.
test('user can clear a saved description and remove the links', async ({
  page,
}) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  const links = new LinksField(page)

  // Given an item that already has a description and two links saved
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Clearable Info Item')
  await item.save()
  const itemId = item.getCurrentItemId()

  await item.fillDescription('A description that should not survive.')
  await links.addLink(1, FDC_URL)
  await links.addLink(2, WIKIDATA_URL)
  await item.saveExisting()

  // Confirm the starting state, so an empty readback below cannot pass on a failed save
  await page.goto(`/items/${itemId}`)
  await expect(item.getDescriptionInput()).toHaveValue(
    'A description that should not survive.',
  )
  await expect(links.getLinkInput(2)).toHaveValue(WIKIDATA_URL)

  // When user empties the description, removes the first link and saves
  await item.fillDescription('')
  await links.removeLink(1)
  await item.saveExisting()

  // Then reopening shows no description and only the Wikidata link
  await page.goto(`/items/${itemId}`)
  await expect(links.getLinkInput(1)).toHaveValue(WIKIDATA_URL)
  await expect(item.getDescriptionInput()).toHaveValue('')
  await expect(links.getLinkInput(2)).toHaveCount(0)

  // When user removes the last link and saves
  await links.removeLink(1)
  await item.saveExisting()

  // Then reopening shows no link at all
  await page.goto(`/items/${itemId}`)
  await expect(links.getField().getByText('No links yet.')).toBeVisible()
  await expect(links.getLinkInput(1)).toHaveCount(0)
})

test('user can assign a tag to an item', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)
  const settings = new SettingsPage(page)

  // Given a tag type exists and a new item
  await settings.createTagType('Category')
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Tagged Item')
  await item.save()

  // When user creates a tag inline and presses the top bar Save
  // (`createAndAssignTag` waits for the "Saved" toast)
  await item.createAndAssignTag('Dairy')

  // Then the assigned tag badge is visible (aria-pressed="true" = assigned state)
  const badge = page.getByRole('button', { name: 'Dairy', pressed: true })
  await expect(badge).toBeVisible()
  // A pressed badge alone proves nothing: a new tag shows as pressed before
  // Save too. Read it again after a reload: that proves the item really has
  // the tag.
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Dairy', pressed: true }),
  ).toBeVisible()
})

test('user can assign a vendor to an item', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given an existing item
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Vendor Item')
  await item.save()

  // When user creates a vendor and presses the top bar Save
  // (`createAndAssignVendor` waits for the "Saved" toast)
  await item.createAndAssignVendor('Costco')

  // Then the vendor badge is visible on the vendors tab, selected
  // (aria-pressed="true")
  const badge = page.getByRole('button', { name: 'Costco', pressed: true })
  await expect(badge).toBeVisible()
  // A new vendor shows as pressed before Save too. Read it again after a
  // reload: that proves the item really has the vendor.
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Costco', pressed: true }),
  ).toBeVisible()
})

test('user can set specific-date expiration on an item', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given a new item
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Expiry Date Item')
  // save() navigates to /items/$id
  await item.save()
  const itemId = item.getCurrentItemId()

  // When user selects "Specific Date" expiration mode on the Info tab — the mode
  // is GLOBAL configuration since v16 — and saves it. The save has to happen
  // before moving to the Stock tab: switching tabs unmounts the form and would
  // discard the unsaved mode, and the per-location "Expires on" field is gated
  // on the saved mode being 'date'.
  await item.selectExpirationMode('Specific Date')
  await item.saveExisting()

  // And then sets THIS location's own due date and a quantity on the Stock tab
  await page.goto(`/items/${itemId}/stock`)
  await item.fillExpirationDueDate('2020-01-01')
  await item.fillPackedQuantity('1')
  await item.saveExisting()

  // Then the item card in the pantry shows the "Expires on" text for the saved date
  await pantry.navigateTo()
  await expect(page.getByText(/Expires on 2020-01-01/)).toBeVisible()
})

test('user can set days-from-purchase expiration on an item', async ({
  page,
}) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given a new item
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Expiry Days Item')
  // save() navigates to /items/$id — capture item ID for the re-open assertion
  await item.save()
  const itemId = item.getCurrentItemId()

  // When user selects "Days from Purchase" mode and enters estimated days.
  // Both are GLOBAL configuration and live on the Info tab since v16, so this
  // is one form and one save — no tab hop in between.
  await item.selectExpirationMode('Days from Purchase')
  await item.fillEstimatedDueDays('30')
  await item.saveExisting()

  // Then revisiting the item's Info tab shows "Days from Purchase" mode persisted
  await page.goto(`/items/${itemId}`)
  await expect(item.getExpirationModeSelector()).toContainText(
    'Days from Purchase',
  )
})

test('user can delete an item', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given an existing item
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Delete Me')
  await item.save()

  // Verify it exists in the pantry
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Delete Me')).toBeVisible()

  // When user opens the item and deletes it
  await pantry.getItemCard('Delete Me').click()
  await item.delete()

  // Then the item no longer appears in the pantry
  await pantry.navigateTo()
  await expect(pantry.getItemCard('Delete Me')).not.toBeVisible()
})

test('user can quick-update item quantity via dialog', async ({ page }) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given an item with targetQuantity=5 and initial packedQuantity=2
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Olive Oil')
  await item.save()
  const itemId = item.getCurrentItemId()
  // No Info-tab detour needed: the item is created valid (consumeAmount 1), so
  // the Stock tab can be filled and saved straight away.

  // Set targetQuantity and initial packedQuantity on the Stock tab
  // (/items/$id/stock). These fields do not exist in the NewItemDialog.
  await page.goto(`/items/${itemId}/stock`)
  await item.fillTargetQuantity('5')
  await item.fillPackedQuantity('2')
  await item.saveExisting()

  // Navigate to pantry
  await pantry.navigateTo()

  // When user clicks the quick update button on the item card
  await pantry.clickQuickUpdate('Olive Oil')

  // Then the quick update dialog opens
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('heading', { name: /Update/i })).toBeVisible()

  // When user fills to full stock (sets packedQuantity = targetQuantity = 5)
  await page.getByRole('button', { name: 'Fill to Full' }).click()

  // And submits
  await page.getByRole('button', { name: 'Update' }).click()

  // Then the dialog closes
  await expect(page.getByRole('dialog')).not.toBeVisible()
})

test('user can quick-update target and refill threshold via dialog', async ({
  page,
}) => {
  const pantry = new PantryPage(page)
  const item = new ItemPage(page)

  // Given an item stocked with targetQuantity=4, refillThreshold=1, packedQuantity=2
  await pantry.navigateTo()
  await pantry.clickAddItem()
  await item.fillName('Rice Vinegar')
  await item.save()
  const itemId = item.getCurrentItemId()

  // Target, refill threshold and packed quantity are per-location Stock fields
  // (/items/$id/stock) — they do not exist in the NewItemDialog.
  await page.goto(`/items/${itemId}/stock`)
  await item.fillTargetQuantity('4')
  await item.fillRefillThreshold('1')
  await item.fillPackedQuantity('2')
  await item.saveExisting()

  // When user opens the quick update dialog from the pantry list
  await pantry.navigateTo()
  await pantry.clickQuickUpdate('Rice Vinegar')
  await expect(pantry.getQuickUpdateDialog()).toBeVisible()

  // And the dialog shows the stored stock settings
  await expect(pantry.getQuickUpdateTargetInput()).toHaveValue('4')
  await expect(pantry.getQuickUpdateRefillInput()).toHaveValue('1')

  // And raises Target with the stepper (targetUnit='package' → step 1: 4 → 5 → 6)
  await pantry.clickQuickUpdateStepper('Increase target quantity')
  await pantry.clickQuickUpdateStepper('Increase target quantity')
  await expect(pantry.getQuickUpdateTargetInput()).toHaveValue('6')

  // And types a new Refill below value directly
  await pantry.getQuickUpdateRefillInput().fill('3')
  await expect(pantry.getQuickUpdateRefillInput()).toHaveValue('3')

  // And submits
  await pantry.submitQuickUpdate()

  // Then the dialog closes
  await expect(pantry.getQuickUpdateDialog()).not.toBeVisible()

  // And both settings are persisted — the item's Stock tab reads them back from
  // the database, so this fails if a pantry view drops either field from the
  // `updates` object it forwards to updateItem.
  await page.goto(`/items/${itemId}/stock`)
  await expect(item.getTargetQuantityInput()).toHaveValue('6')
  await expect(item.getRefillThresholdInput()).toHaveValue('3')
})
