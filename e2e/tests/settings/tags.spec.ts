import { expect, type Page, test } from '@playwright/test'
import { CLOUD_WEB_URL } from '../../constants'
import { seedCloudFixture } from '../../helpers/cloudSeed'
import { cleanupCloudData } from '../../helpers/cloudTeardown'
import type { Fixture } from '../../helpers/fixture'
import { seedLocalFixture } from '../../helpers/localSeed'
import { ItemPage } from '../../pages/ItemPage'
import { PantryPage } from '../../pages/PantryPage'
import { TagConversionPage } from '../../pages/settings/TagConversionPage'
import { TagDetailPage } from '../../pages/settings/TagDetailPage'
import { TagsPage } from '../../pages/settings/TagsPage'
import { makeGql } from '../../utils/cloud'

// Seed tag types and tags directly into IndexedDB.
// Navigate to '/' first so Dexie initialises the DB schema.
async function seedTags(
  page: Page,
  tagTypes: { name: string; color?: string }[],
  tags: { name: string; typeIndex: number }[] = [],
): Promise<{ tagTypeIds: string[]; tagIds: string[] }> {
  await page.goto('/')

  const tagTypeIds = tagTypes.map(() => crypto.randomUUID())
  const tagIds = tags.map(() => crypto.randomUUID())
  const now = new Date().toISOString()

  await page.evaluate(
    async ({ tagTypeIds, tagIds, tagTypes, tags, now }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })

      const put = (storeName: string, record: object) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(storeName, 'readwrite')
          const req = tx.objectStore(storeName).put(record)
          req.onsuccess = () => resolve()
          req.onerror = () => reject(req.error)
        })

      for (let i = 0; i < tagTypes.length; i++) {
        await put('tagTypes', {
          id: tagTypeIds[i],
          name: tagTypes[i].name,
          color: tagTypes[i].color ?? 'blue',
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
      }

      for (let i = 0; i < tags.length; i++) {
        await put('tags', {
          id: tagIds[i],
          name: tags[i].name,
          typeId: tagTypeIds[tags[i].typeIndex],
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
      }
    },
    { tagTypeIds, tagIds, tagTypes, tags, now },
  )

  return { tagTypeIds, tagIds }
}

// Seed an item directly into IndexedDB (used for Items tab test in local mode)
async function seedItem(
  page: Page,
  name: string,
  tagIds: string[] = [],
): Promise<string> {
  const itemId = crypto.randomUUID()
  const now = new Date().toISOString()

  await page.evaluate(
    async ({ itemId, name, tagIds, now }) => {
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
          tagIds,
          vendorIds: [],
          // Stock configuration is global to the Item since v16.
          targetUnit: 'package',
          consumeAmount: 0,
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
      // Stock the item in the default location so the location-scoped pantry
      // (PR D) shows it. Without an itemStocks row the item is hidden.
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('itemStocks', 'readwrite')
        const req = tx.objectStore('itemStocks').put({
          id: `stock-${itemId}`,
          itemId,
          locationId: 'local',
          targetQuantity: 0,
          refillThreshold: 0,
          packedQuantity: 0,
          unpackedQuantity: 0,
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    },
    { itemId, name, tagIds, now },
  )

  return itemId
}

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

test.skip('user can move a tag to a different type via drag-and-drop', async ({
  page,
}) => {
  // SKIPPED: dnd-kit uses a PointerSensor that doesn't activate reliably via
  // Playwright's synthetic mouse events in headless Chromium. The drag wrapper
  // has role="button" (from dnd-kit) but the 8px activation threshold is not
  // consistently triggered, so the undo toast never appears after two attempts.
  const tagsPage = new TagsPage(page)

  // Given: two tag types "Protein" and "Grain", with tag "Rice" under "Grain"
  await seedTags(
    page,
    [
      { name: 'Grain', color: 'amber' },
      { name: 'Protein', color: 'green' },
    ],
    [{ name: 'Rice', typeIndex: 0 }],
  )

  // When: navigate to tags page
  await tagsPage.navigateTo()
  await expect(tagsPage.getTagBadge('Rice')).toBeVisible()

  // And: drag "Rice" from "Grain" card to "Protein" card
  await tagsPage.dragTagToType('Rice', 'Protein')

  // Then: a toast appears confirming the move
  await expect(tagsPage.getUndoToast()).toBeVisible()

  // And: "Rice" badge is visible (it's now under Protein)
  await expect(tagsPage.getTagBadge('Rice')).toBeVisible()

  // When: user clicks Undo
  await tagsPage.clickUndo()

  // Then: the toast is gone and Rice is still visible (moved back to Grain)
  await expect(tagsPage.getUndoToast()).not.toBeVisible()
  await expect(tagsPage.getTagBadge('Rice')).toBeVisible()
})

test('user can edit tag name and type on Info tab', async ({
  page,
  baseURL,
}) => {
  const detail = new TagDetailPage(page)
  const tagsPage = new TagsPage(page)

  let tagId: string

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: UI-driven setup — create two tag types and a tag
    await tagsPage.navigateTo()
    await tagsPage.clickNewTagType()
    await tagsPage.fillTagTypeName('Protein')
    await tagsPage.submitTagTypeDialog()
    await expect(tagsPage.getTagTypeCard('Protein')).toBeVisible()
    await tagsPage.clickNewTagType()
    await tagsPage.fillTagTypeName('Dairy')
    await tagsPage.submitTagTypeDialog()
    await expect(tagsPage.getTagTypeCard('Dairy')).toBeVisible()
    await tagsPage.clickNewTag('Protein')
    await tagsPage.fillTagName('Chicken')
    await tagsPage.submitTagDialog()
    await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()

    // Navigate to tag detail via badge click; extract ID from URL.
    // TanStack Router's index child renders at /settings/household/tags/{id}/ (trailing slash),
    // so use a path-contains check and strip the trailing slash when extracting the ID.
    await tagsPage.clickTagBadgeToNavigate('Chicken')
    await page.waitForURL(/\/settings\/household\/tags\/[^/]/)
    tagId = new URL(page.url()).pathname.split('/').filter(Boolean).pop()!
  } else {
    // Local: seed directly into IndexedDB and navigate by ID
    const { tagIds } = await seedTags(
      page,
      [
        { name: 'Protein', color: 'green' },
        { name: 'Dairy', color: 'blue' },
      ],
      [{ name: 'Chicken', typeIndex: 0 }],
    )
    tagId = tagIds[0]
    await detail.navigateTo(tagId)
  }

  // When: change the name to "Turkey"
  await detail.fillName('Turkey')

  // And: change the type to "Dairy"
  await detail.selectType('Dairy')

  // And: save with Save in the top bar (issue #540)
  await detail.clickSave()

  // Then: the page stays, and Save is off again once the save is done
  await detail.expectSaveDone()
  expect(new URL(page.url()).pathname).toContain(tagId)

  // When: rename again and press Enter in the name field
  await detail.fillName('Turkey Qx')
  await expect(detail.saveButton()).toBeEnabled()
  await page.getByLabel('Name', { exact: true }).press('Enter')

  // Then: Enter saved too, and the page stays
  await detail.expectSaveDone()

  // And: a fresh load shows the last name and the new type
  await detail.navigateTo(tagId)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(
    'Turkey Qx',
  )
  await expect(page.getByLabel('Tag Type')).toHaveText(/dairy/i)
})

test('user can assign and unassign an item on Items tab', async ({
  page,
  baseURL,
}) => {
  const detail = new TagDetailPage(page)

  let tagId: string

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: UI-driven setup — create tag type, tag, and item
    const tagsPage = new TagsPage(page)
    const pantry = new PantryPage(page)
    const item = new ItemPage(page)

    await tagsPage.navigateTo()
    await tagsPage.clickNewTagType()
    await tagsPage.fillTagTypeName('Protein')
    await tagsPage.submitTagTypeDialog()
    await tagsPage.clickNewTag('Protein')
    await tagsPage.fillTagName('Chicken')
    await tagsPage.submitTagDialog()
    await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()

    // Get tag ID from URL before navigating away to create item.
    // TanStack Router renders the index child at /settings/household/tags/{id}/ (trailing slash).
    await tagsPage.clickTagBadgeToNavigate('Chicken')
    await page.waitForURL(/\/settings\/household\/tags\/[^/]/)
    tagId = new URL(page.url()).pathname.split('/').filter(Boolean).pop()!

    // Create item via pantry UI
    await pantry.navigateTo()
    await pantry.clickAddItem()
    await item.fillName('Eggs')
    await item.save()

    // Navigate to tag detail Items tab
    await detail.navigateToItems(tagId)
  } else {
    // Local: seed tag and item directly into IndexedDB
    const { tagIds } = await seedTags(
      page,
      [{ name: 'Protein', color: 'green' }],
      [{ name: 'Chicken', typeIndex: 0 }],
    )
    tagId = tagIds[0]
    await seedItem(page, 'Eggs')
    await detail.navigateToItems(tagId)
  }

  // Then: "Eggs" shows as unassigned (Add checkbox visible)
  await expect(detail.getItemCheckbox('Eggs')).toBeVisible()

  // When: user checks the "Eggs" checkbox and presses Save
  await detail.toggleItem('Eggs')
  await expect(detail.getAssignedItemCheckbox('Eggs')).toBeVisible()
  await detail.saveItems()

  // Then: a fresh load shows "Eggs" assigned (the Save wrote it)
  await page.reload()
  await expect(detail.getAssignedItemCheckbox('Eggs')).toBeVisible()

  // When: user unchecks the "Eggs" checkbox and presses Save
  await detail.toggleItem('Eggs')
  await expect(detail.getItemCheckbox('Eggs')).toBeVisible()
  await detail.saveItems()

  // Then: a fresh load shows "Eggs" unassigned again
  await page.reload()
  await expect(detail.getItemCheckbox('Eggs')).toBeVisible()
})

// Bulk edit polish, decision BP6 (owner answer P6): no toolbar scrolls away
// with its list. The Items tab lives in the page's scroll area, so its
// toolbar rows are sticky. Local only: the layout is the same in cloud.
test('user keeps the Items tab toolbar on screen while the list scrolls', async ({
  page,
  baseURL,
}) => {
  test.skip(baseURL === CLOUD_WEB_URL, 'local mode only: same layout')
  // Given a tag and 30 items, on a short phone screen
  await page.setViewportSize({ width: 390, height: 600 })
  const { tagIds } = await seedTags(
    page,
    [{ name: 'Protein', color: 'green' }],
    [{ name: 'Chicken', typeIndex: 0 }],
  )
  for (let i = 1; i <= 30; i++) {
    await seedItem(page, `Item ${String(i).padStart(2, '0')}`)
  }
  const detail = new TagDetailPage(page)
  await detail.navigateToItems(tagIds[0] as string)
  const search = page.getByRole('button', { name: 'Toggle search' })
  await expect(search).toBeInViewport()

  // When the list is scrolled to its last item
  const last = detail.getItemCheckbox('Item 30')
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport()
  await expect(detail.getItemCheckbox('Item 01')).not.toBeInViewport()

  // Then the search button is still on screen, and nothing covers it
  await expect(search).toBeInViewport()
  await search.click({ trial: true })
})

test('user can delete a tag type', async ({ page, baseURL }) => {
  const tagsPage = new TagsPage(page)

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: create via UI
    await tagsPage.navigateTo()
    await tagsPage.clickNewTagType()
    await tagsPage.fillTagTypeName('Protein')
    await tagsPage.submitTagTypeDialog()
  } else {
    // Local: seed via IndexedDB and navigate
    await seedTags(page, [{ name: 'Protein', color: 'green' }])
    await tagsPage.navigateTo()
  }

  await expect(tagsPage.getTagTypeCard('Protein')).toBeVisible()

  // When: user clicks the delete (trash) button on the tag type card
  await tagsPage.clickDeleteTagType('Protein')

  // And: confirms deletion
  await tagsPage.confirmDelete()

  // Then: the "Protein" card is gone
  await expect(tagsPage.getTagTypeCard('Protein')).not.toBeVisible()
})

test('user can delete a tag', async ({ page, baseURL }) => {
  const tagsPage = new TagsPage(page)

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: create via UI
    await tagsPage.navigateTo()
    await tagsPage.clickNewTagType()
    await tagsPage.fillTagTypeName('Protein')
    await tagsPage.submitTagTypeDialog()
    await tagsPage.clickNewTag('Protein')
    await tagsPage.fillTagName('Chicken')
    await tagsPage.submitTagDialog()
  } else {
    // Local: seed via IndexedDB and navigate
    await seedTags(
      page,
      [{ name: 'Protein', color: 'green' }],
      [{ name: 'Chicken', typeIndex: 0 }],
    )
    await tagsPage.navigateTo()
  }

  await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()

  // When: user clicks the X button on the "Chicken" badge
  await tagsPage.clickDeleteTag('Chicken')

  // And: confirms deletion
  await tagsPage.confirmDelete()

  // Then: "Chicken" badge is gone
  await expect(tagsPage.getTagBadge('Chicken')).not.toBeVisible()
})

test('user can add a tag to a tag type', async ({ page }) => {
  const tagsPage = new TagsPage(page)

  // Given: tag type "Protein" exists (created via UI — works in both local and cloud mode)
  await tagsPage.navigateTo()
  await tagsPage.clickNewTagType()
  await tagsPage.fillTagTypeName('Protein')
  await tagsPage.submitTagTypeDialog()
  await expect(tagsPage.getTagTypeCard('Protein')).toBeVisible()

  // When: user clicks "New Tag" inside the Protein card
  await tagsPage.clickNewTag('Protein')

  // And: fills the tag name and submits
  await tagsPage.fillTagName('Chicken')
  await tagsPage.submitTagDialog()

  // Then: "Chicken" badge appears
  await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()
})

test('user can create a tag type', async ({ page }) => {
  const tags = new TagsPage(page)

  // Given: the tags settings page is empty
  await tags.navigateTo()

  // When: user clicks "New Tag Type", fills the name in the dialog, and saves
  await tags.clickNewTagType()
  await tags.fillTagTypeName('Protein')
  await tags.submitTagTypeDialog()

  // Then: a card with heading "Protein" appears
  await expect(tags.getTagTypeCard('Protein')).toBeVisible()
})

test.describe('tag type creation via Enter key', () => {
  test('tag type dialog submits on Enter key press in Name input', async ({
    page,
  }) => {
    const tags = new TagsPage(page)

    // Given: the tags settings page is open and the New Tag Type dialog is open
    await tags.navigateTo()
    await tags.clickNewTagType()

    // When: user fills in "Produce" in the dialog Name input and presses Enter
    await tags.fillTagTypeName('Produce')
    // Press Enter to submit the dialog form — tests that the form's onSubmit handler fires
    // and does NOT cause a page reload (a reload would navigate away from the SPA)
    // (TagTypeInfoForm — <form onSubmit={...}>)
    await page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .press('Enter')

    // Then: the "Produce" heading appears — proving mutation completed and dialog closed
    await expect(tags.getTagTypeCard('Produce')).toBeVisible()

    // And: the dialog is closed (no longer visible)
    await expect(page.getByRole('dialog')).not.toBeVisible()
  })
})

test.describe('tag dialogs: Cancel and Save in the footer', () => {
  // Since 2026-12-09 all three tag dialogs put Cancel (left) and Save (right)
  // in the dialog footer, outside the <form>. Save is tied to the form by the
  // `form` attribute, so Enter in a field must still save. jsdom cannot
  // check that for a form with more than one text field, so it is checked
  // here, in a real browser.
  test('user can add a tag and rename a tag type by pressing Enter', async ({
    page,
  }) => {
    const tags = new TagsPage(page)

    // Given: a tag type "Protein"
    await tags.navigateTo()
    await tags.clickNewTagType()
    await tags.fillTagTypeName('Protein')
    await tags.submitTagTypeDialog()
    await expect(tags.getTagTypeCard('Protein')).toBeVisible()

    // When: the user adds a tag and presses Enter in its name field
    await tags.clickNewTag('Protein')
    await tags.fillTagName('Chicken')
    await page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .press('Enter')

    // Then: the tag is saved and the dialog closes
    await expect(tags.getTagBadge('Chicken')).toBeVisible()
    await expect(page.getByRole('dialog')).toBeHidden()

    // When: the user renames the tag type and presses Enter. This form has
    // two text fields (the name and the description), so only a submit
    // button tied to the form makes Enter save
    await tags.clickEditTagType('Protein')
    const name = page.getByRole('dialog').getByLabel('Name', { exact: true })
    await name.fill('Meat')
    await name.press('Enter')

    // Then: the new name is saved and the dialog closes (it stayed open
    // before the form lock, owner decision D1). If Enter had not saved, the
    // dialog would stay and the card would still say "Protein"
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(tags.getTagTypeCard('Meat')).toBeVisible()
    await expect(tags.getTagTypeCard('Protein')).toHaveCount(0)
  })

  test('user sees Cancel on the left and Save on the right, on one row, in each tag dialog on a phone', async ({
    page,
  }) => {
    const tags = new TagsPage(page)

    // Given: a tag type "Protein", made at desktop width
    await tags.navigateTo()
    await tags.clickNewTagType()
    await tags.fillTagTypeName('Protein')
    await tags.submitTagTypeDialog()
    await expect(tags.getTagTypeCard('Protein')).toBeVisible()

    async function expectFooterRow() {
      const cancel = tags.dialogButton('Cancel')
      const save = tags.dialogButton('Save')
      await expect(cancel).toBeInViewport()
      await expect(save).toBeInViewport()
      const c = await cancel.boundingBox()
      const s = await save.boundingBox()
      const d = await page.getByRole('dialog').boundingBox()
      if (!c || !s || !d) throw new Error('no box')
      // Cancel left, Save right, on one row
      expect(c.x + c.width).toBeLessThan(s.x)
      expect(Math.abs(c.y - s.y)).toBeLessThan(4)
      // Save is not the old full-width button
      expect(s.width).toBeLessThan(d.width / 2)
      // Cancel closes the dialog
      await cancel.click()
      await expect(page.getByRole('dialog')).toBeHidden()
    }

    // The Edit button shows its text only from lg up, so open Edit Tag Type
    // first, then go to phone width
    await tags.clickEditTagType('Protein')
    await page.setViewportSize({ width: 390, height: 844 })
    await expectFooterRow()

    // When: New Tag Type opens on a phone
    await tags.clickNewTagType()
    await expectFooterRow()

    // When: Add Tag opens on a phone
    await tags.clickNewTag('Protein')
    await expectFooterRow()
  })
})

test.describe('tag type dialog closes after button submit', () => {
  test('tag type dialog closes after successful creation via Save button', async ({
    page,
  }) => {
    const tags = new TagsPage(page)

    // Given: the tags settings page is open and the New Tag Type dialog is open
    await tags.navigateTo()
    await tags.clickNewTagType()

    // When: user fills "Protein" in the dialog Name input and clicks Save
    // (Using "Protein" — not in seed data — to avoid duplicate heading conflict)
    await tags.fillTagTypeName('Protein')
    await tags.submitTagTypeDialog()

    // Then: "Protein" heading appears
    await expect(tags.getTagTypeCard('Protein')).toBeVisible()

    // And: the dialog is closed (not still visible after save)
    // Regression guard: dialog must close on successful creation.
    await expect(page.getByRole('dialog')).not.toBeVisible()
  })
})

test.describe('new tag from item tags tab', () => {
  test('user can create a new tag from item tags tab, see it selected, and save it to the item', async ({
    page,
    baseURL,
  }) => {
    const pantry = new PantryPage(page)
    const item = new ItemPage(page)
    const tagsPage = new TagsPage(page)

    // Given: an item "Test Apple" exists and a tag type "Fruit" with tag "Organic" exists
    if (baseURL === CLOUD_WEB_URL) {
      // Cloud: UI-driven setup
      await tagsPage.navigateTo()
      await tagsPage.clickNewTagType()
      await tagsPage.fillTagTypeName('Fruit')
      await tagsPage.submitTagTypeDialog()
      await expect(tagsPage.getTagTypeCard('Fruit')).toBeVisible()
      await tagsPage.clickNewTag('Fruit')
      await tagsPage.fillTagName('Organic')
      await tagsPage.submitTagDialog()
      await expect(tagsPage.getTagBadge('Organic')).toBeVisible()

      await pantry.navigateTo()
      await pantry.clickAddItem()
      await item.fillName('Test Apple')
      await item.save()
    } else {
      // Local: seed tags directly, create item via UI
      await seedTags(
        page,
        [{ name: 'Fruit', color: 'green' }],
        [{ name: 'Organic', typeIndex: 0 }],
      )
      await pantry.navigateTo()
      await pantry.clickAddItem()
      await item.fillName('Test Apple')
      await item.save()
    }

    // Capture the item ID now (while on the item page) before navigating away
    const itemId = item.getCurrentItemId()

    // When: navigate to the item's tags tab
    await page.goto(`/items/${itemId}/tags`)

    // And: click "New Tag" under the "Fruit" section, type "Fresh", submit.
    // Use exact: true so "New Tag" does not also match the "New Tag Type" button
    // (both live on /items/$id/tags — src/routes/items/$id/tags.tsx).
    await page
      .getByRole('button', { name: 'New Tag', exact: true })
      .first()
      .click()
    // AddNameDialog input: label "Name" (src/components/AddNameDialog/index.tsx:41)
    await page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .fill('Fresh')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /add tag/i })
      .click()

    // Then: the "Fresh" badge is visible and in a selected/pressed state (aria-pressed=true)
    // Tag badges on item tags tab: role="button" aria-pressed={isSelected}
    // (src/routes/items/$id/tags.tsx:91)
    await expect(
      page.getByRole('button', { name: /fresh/i, pressed: true }),
    ).toBeVisible()

    // When: the user presses the top bar Save. The new tag is created at
    // once, but only Save gives it to the item (item relations Save).
    await item.saveRelations()

    // Then: it persists after navigating away and back to the tags tab
    await pantry.navigateTo()
    await page.goto(`/items/${itemId}/tags`)

    // The "Fresh" badge should still be selected (assigned to the item)
    await expect(
      page.getByRole('button', { name: /fresh/i, pressed: true }),
    ).toBeVisible()
  })
})

test.describe('tag item count after tag assignment', () => {
  test('tag item count updates after tag is assigned to an item', async ({
    page,
    baseURL,
  }) => {
    const tagsPage = new TagsPage(page)
    const detail = new TagDetailPage(page)
    const pantry = new PantryPage(page)
    const item = new ItemPage(page)

    let tagId: string

    // Given: a tag type "Category" and tag "Fresh" exist; an item "Test Apple" exists WITHOUT the tag
    if (baseURL === CLOUD_WEB_URL) {
      // Cloud: UI-driven setup
      await tagsPage.navigateTo()
      await tagsPage.clickNewTagType()
      await tagsPage.fillTagTypeName('Category')
      await tagsPage.submitTagTypeDialog()
      await expect(tagsPage.getTagTypeCard('Category')).toBeVisible()
      await tagsPage.clickNewTag('Category')
      await tagsPage.fillTagName('Fresh')
      await tagsPage.submitTagDialog()
      await expect(tagsPage.getTagBadge('Fresh')).toBeVisible()

      // Get tag ID from URL
      await tagsPage.clickTagBadgeToNavigate('Fresh')
      await page.waitForURL(/\/settings\/household\/tags\/[^/]/)
      tagId = new URL(page.url()).pathname.split('/').filter(Boolean).pop()!

      // Create item (untagged)
      await pantry.navigateTo()
      await pantry.clickAddItem()
      await item.fillName('Test Apple')
      await item.save()
    } else {
      // Local: seed tag and item directly into IndexedDB — item has NO tags
      const { tagIds } = await seedTags(
        page,
        [{ name: 'Category', color: 'blue' }],
        [{ name: 'Fresh', typeIndex: 0 }],
      )
      tagId = tagIds[0]
      await seedItem(page, 'Test Apple') // no tagIds = untagged
    }

    // First: load the tags list page to prime the TanStack Query cache with count=0
    await tagsPage.navigateTo()
    // Confirm count is 0 — delete dialog says "no item is using it"
    await tagsPage.clickDeleteTag('Fresh')
    await expect(tagsPage.getDeleteDialog()).toContainText(
      'no item is using it',
    )
    await tagsPage.cancelDeleteDialog()

    // When: SPA-navigate to tag detail page (keeps TanStack Query cache alive)
    // Click the "Fresh" badge to navigate to the tag detail page
    await tagsPage.clickTagBadgeToNavigate('Fresh')
    await page.waitForURL(/\/settings\/household\/tags\/[^/]/)

    // SPA-navigate to Items tab by clicking the tab link
    // Tab link in row 2 (`DetailTab`, to="/settings/household/tags/$id/items",
    // src/routes/settings/household/tags/$id.tsx)
    await page
      .locator(`a[href$="/settings/household/tags/${tagId}/items"]`)
      .click()
    await page.waitForURL(`**/settings/household/tags/${tagId}/items`)
    await expect(detail.getItemCheckbox('Test Apple')).toBeVisible()

    // Assign the item: tick it, then the top bar Save writes it
    await detail.toggleItem('Test Apple')
    await expect(detail.getAssignedItemCheckbox('Test Apple')).toBeVisible()
    await detail.saveItems()

    // Navigate back via the "Go back" button (SPA navigation — preserves TanStack Query cache)
    // "Go back" from items tab: isSamePage()/navigation history logic means it skips the
    // tag detail info page (same tag ID) and goes directly to the tags list.
    // (src/hooks/useAppNavigation.ts — isSamePage filters /settings/household/tags/:id/* as same page)
    // aria-label="Go back" (src/routes/settings/household/tags/$id.tsx:101, common.goBack = "Go back")
    await page.getByRole('button', { name: 'Go back' }).click()
    await page.waitForURL(/\/settings\/household\/tags$/)

    // Then: the tags list page must show the updated count for "Fresh"
    // The cached count query must have been invalidated by the Save
    // (useSetTagItems)
    // (without the fix, count stays at 0 because queryClient.invalidateQueries is missing)
    // Click delete to read the count from the dialog description
    await tagsPage.clickDeleteTag('Fresh')
    // Dialog description: "We are about to delete "Fresh", removing it from 1 item."
    // (src/i18n/locales/en.json: settings.tags.tag.deleteWithItems_one)
    await expect(tagsPage.getDeleteDialog()).toContainText(
      'removing it from 1 item',
    )

    // Cancel — do not delete
    await tagsPage.cancelDeleteDialog()
  })
})

test.describe('tag item count after item deletion', () => {
  test('tag item count updates after item is deleted', async ({
    page,
    baseURL,
  }) => {
    const tagsPage = new TagsPage(page)
    const pantry = new PantryPage(page)
    const item = new ItemPage(page)

    // Given: a tag type "Category" and tag "Perishable" exist; an item "Test Banana" is tagged with "Perishable"
    if (baseURL === CLOUD_WEB_URL) {
      // Cloud: UI-driven setup
      await tagsPage.navigateTo()
      await tagsPage.clickNewTagType()
      await tagsPage.fillTagTypeName('Category')
      await tagsPage.submitTagTypeDialog()
      await expect(tagsPage.getTagTypeCard('Category')).toBeVisible()
      await tagsPage.clickNewTag('Category')
      await tagsPage.fillTagName('Perishable')
      await tagsPage.submitTagDialog()
      await expect(tagsPage.getTagBadge('Perishable')).toBeVisible()

      // Create item and assign the tag via item tags tab
      await pantry.navigateTo()
      await pantry.clickAddItem()
      await item.fillName('Test Banana')
      await item.save()
      await item.navigateToTab('tags')
      // Toggle the "Perishable" badge to assign it (initially unselected)
      await page
        .getByRole('button', { name: /perishable/i, pressed: false })
        .click()
      await expect(
        page.getByRole('button', { name: /perishable/i, pressed: true }),
      ).toBeVisible()
      // A press changes only the screen; the top bar Save writes the tag
      await item.saveRelations()
    } else {
      // Local: seed tag type + tag, then seed item with the tag already assigned
      const { tagIds } = await seedTags(
        page,
        [{ name: 'Category', color: 'blue' }],
        [{ name: 'Perishable', typeIndex: 0 }],
      )
      const perishableId = tagIds[0]
      await seedItem(page, 'Test Banana', [perishableId])

      // Navigate to pantry so TanStack Query cache is populated
      await pantry.navigateTo()
    }

    // When: navigate to settings tags page and check the item count for "Perishable"
    await tagsPage.navigateTo()

    // The badge text includes the count: "Perishable (1)" (src/routes/settings/household/tags/index.tsx:123)
    // Click the delete button to open the dialog and read the count from the description
    await tagsPage.clickDeleteTag('Perishable')
    // Dialog description says: "We are about to delete "Perishable", removing it from 1 item."
    // (src/i18n/locales/en.json: settings.tags.tag.deleteWithItems_one)
    await expect(tagsPage.getDeleteDialog()).toContainText(
      'removing it from 1 item',
    )

    // Cancel so we don't delete the tag
    await tagsPage.cancelDeleteDialog()

    // Then: navigate to the item and delete it
    await pantry.navigateTo()
    await pantry.getItemCard('Test Banana').click()
    await item.delete()

    // And: navigate back to settings tags page and verify the count is now 0
    await tagsPage.navigateTo()

    // Click delete again to check the updated count in the dialog
    await tagsPage.clickDeleteTag('Perishable')
    // Dialog now says: "It's safe to delete "Perishable" since no item is using it."
    // (src/i18n/locales/en.json: settings.tags.tag.deleteNoItems)
    await expect(tagsPage.getDeleteDialog()).toContainText(
      'no item is using it',
    )

    // Cancel — do not actually delete
    await tagsPage.cancelDeleteDialog()
  })
})

// Seed tag types and tags (with optional parentId) directly into IndexedDB.
// Extends the existing seedTags helper to support the nested tag hierarchy.
async function seedTagsWithParents(
  page: Page,
  tagTypes: { name: string; color?: string }[],
  tags: { name: string; typeIndex: number; parentIndex?: number }[] = [],
): Promise<{ tagTypeIds: string[]; tagIds: string[] }> {
  await page.goto('/')

  const tagTypeIds = tagTypes.map(() => crypto.randomUUID())
  const tagIds = tags.map(() => crypto.randomUUID())
  const now = new Date().toISOString()

  await page.evaluate(
    async ({ tagTypeIds, tagIds, tagTypes, tags, now }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })

      const put = (storeName: string, record: object) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(storeName, 'readwrite')
          const req = tx.objectStore(storeName).put(record)
          req.onsuccess = () => resolve()
          req.onerror = () => reject(req.error)
        })

      for (let i = 0; i < tagTypes.length; i++) {
        await put('tagTypes', {
          id: tagTypeIds[i],
          name: tagTypes[i].name,
          color: tagTypes[i].color ?? 'blue',
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
      }

      for (let i = 0; i < tags.length; i++) {
        const record: Record<string, unknown> = {
          id: tagIds[i],
          name: tags[i].name,
          typeId: tagTypeIds[tags[i].typeIndex],
          createdAt: new Date(now),
          updatedAt: new Date(now),
        }
        // Only set parentId when a parentIndex is provided
        if (tags[i].parentIndex !== undefined) {
          record.parentId = tagIds[tags[i].parentIndex as number]
        }
        await put('tags', record)
      }
    },
    { tagTypeIds, tagIds, tagTypes, tags, now },
  )

  return { tagTypeIds, tagIds }
}

test('user can create a tag with a parent tag', async ({ page, baseURL }) => {
  const tagsPage = new TagsPage(page)

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: UI-driven setup — create tag type and parent tag via UI.
    // New UI: "New Tag Type" button opens a dialog; fill Name + click Save inside dialog.
    // (src/routes/settings/household/tags/index.tsx — Dialog with TagTypeInfoForm)
    await tagsPage.navigateTo()
    await tagsPage.clickNewTagType()
    await page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .fill('Protein')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /save/i })
      .click()
    await expect(tagsPage.getTagTypeCard('Protein')).toBeVisible()

    await tagsPage.clickNewTag('Protein')
    await tagsPage.fillTagName('Chicken')
    await tagsPage.submitTagDialog()
    await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()
  } else {
    // Local: seed tag type and parent tag directly into IndexedDB
    await seedTagsWithParents(
      page,
      [{ name: 'Protein', color: 'green' }],
      [{ name: 'Chicken', typeIndex: 0 }],
    )
    await tagsPage.navigateTo()
    await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()
  }

  // When: user clicks "New Tag" inside the Protein card
  await tagsPage.clickNewTag('Protein')

  // And: fills the child tag name "Grilled Chicken"
  await tagsPage.fillTagName('Grilled Chicken')

  // And: selects "Chicken" as the parent
  await tagsPage.selectTagParent('Chicken')

  // And: submits the dialog
  await tagsPage.submitTagDialog()

  // Then: "Grilled Chicken" badge appears in the tags list
  // Child tags (depth >= 1) are drag-disabled, so no role="button" from dnd-kit.
  // Match by text content rendered inside the Badge div: "{name} (0)"
  // (src/routes/settings/household/tags/index.tsx — DraggableTagBadge renders
  // TagBadge inside a link when the tag cannot be dragged)
  await expect(page.getByText(/^Grilled Chicken \(\d+\)$/)).toBeVisible()
})

test('user can delete a parent tag with cascade (deletes child tags too)', async ({
  page,
  baseURL,
}) => {
  const tagsPage = new TagsPage(page)

  if (baseURL === CLOUD_WEB_URL) {
    // Cloud: UI-driven setup — create tag type, parent tag "Chicken", child tag "Grilled Chicken"
    await tagsPage.navigateTo()
    await tagsPage.clickNewTagType()
    await page
      .getByRole('dialog')
      .getByLabel('Name', { exact: true })
      .fill('Protein')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /save/i })
      .click()
    await expect(tagsPage.getTagTypeCard('Protein')).toBeVisible()

    // Create parent tag "Chicken"
    await tagsPage.clickNewTag('Protein')
    await tagsPage.fillTagName('Chicken')
    await tagsPage.submitTagDialog()
    await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()

    // Round-trip to Chicken's detail page and back. It used to read the tag id
    // out of the URL into `parentTagId`, which nothing ever read — the test
    // navigates by clicking the badge further down, not by id. The id read is
    // gone; the navigation is left exactly as it was, because changing a cloud
    // spec's click flow would need a cloud E2E run to prove safe and this
    // change does not.
    await tagsPage.clickTagBadgeToNavigate('Chicken')
    await page.waitForURL(/\/settings\/household\/tags\/[^/]/)
    await page.goBack()

    // Create child tag "Grilled Chicken" with parent "Chicken"
    await tagsPage.clickNewTag('Protein')
    await tagsPage.fillTagName('Grilled Chicken')
    await tagsPage.selectTagParent('Chicken')
    await tagsPage.submitTagDialog()
    await expect(page.getByText(/^Grilled Chicken \(\d+\)$/)).toBeVisible()
  } else {
    // Local: seed tag type, parent tag "Chicken" (index 0), child tag "Grilled Chicken" (index 1)
    await seedTagsWithParents(
      page,
      [{ name: 'Protein', color: 'green' }],
      [
        { name: 'Chicken', typeIndex: 0 },
        { name: 'Grilled Chicken', typeIndex: 0, parentIndex: 0 },
      ],
    )
  }

  // Verify both tags appear on the tags list page
  await tagsPage.navigateTo()
  await expect(tagsPage.getTagBadge('Chicken')).toBeVisible()
  await expect(page.getByText(/^Grilled Chicken \(\d+\)$/)).toBeVisible()

  // When: user navigates to the "Chicken" tag detail page
  // The cascade/orphan dialog appears on the tag detail page (not the list page)
  // because the list page DeleteButton only supports no-children tags.
  // (src/routes/settings/household/tags/$id/index.tsx:63-68)
  //
  // Cloud: use SPA navigation (click the badge) instead of page.goto() to preserve
  // the Apollo InMemoryCache. page.goto() reloads the app and clears the cache, which
  // forces a fresh GetTags fetch that may race against React re-rendering childTags.
  // Clicking the badge is a soft navigation — the Apollo cache (already updated by the
  // createTag mutation's refetchQueries) is in memory and hasChildren===true immediately.
  // (src/routes/settings/household/tags/$id/index.tsx:58-61, src/hooks/useTags.ts:205)
  await tagsPage.clickTagBadgeToNavigate('Chicken')
  await page.waitForURL(/\/settings\/household\/tags\/[^/]/)
  // Wait for the tag detail layout to render — the tag name appears in the header h1
  // (src/routes/settings/household/tags/$id.tsx:106)
  await page.waitForSelector('h1')
  await expect(page.locator('h1')).toContainText('Chicken', {
    ignoreCase: true,
  })

  // And: clicks the "Delete" button — which opens the cascade/orphan dialog
  // (only visible when the tag has children; rendered as Button variant="destructive-ghost")
  // (src/routes/settings/household/tags/$id/index.tsx:118-127)
  await page.getByRole('button', { name: /^delete$/i }).click()

  // Then: the "This tag has child tags" dialog appears
  // (src/i18n/locales/en.json: settings.tags.tag.deleteParentTitle)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await expect(page.getByRole('alertdialog')).toContainText(
    'This tag has child tags',
  )

  // When: user clicks "Delete all child tags" (cascade option)
  // (src/i18n/locales/en.json: settings.tags.tag.deleteParentCascade = "Delete all child tags")
  // (src/routes/settings/household/tags/$id/index.tsx:154-160 — AlertDialogAction variant="destructive")
  await page.getByRole('button', { name: 'Delete all child tags' }).click()

  // Then: navigates back to tags list (goBack() is called after cascade delete)
  await page.waitForURL(/\/settings\/household\/tags$/)

  // And: both "Chicken" and "Grilled Chicken" are gone
  await expect(tagsPage.getTagBadge('Chicken')).not.toBeVisible()
  await expect(page.getByText(/^Grilled Chicken \(\d+\)$/)).not.toBeVisible()
})

// A11y keyboard sweep (docs/global/bugs/2026-12-03-bug-a11y-keyboard-sweep.md).
// The unit test runs in jsdom. This one runs in a real browser, where dnd-kit's
// keyboard sensor also listens, so it proves Enter opens the page and does
// not start a drag.
test('user can open a tag from the keyboard on the tags list', async ({
  page,
  baseURL,
}) => {
  const tagsPage = new TagsPage(page)

  // Given a tag type with one tag
  if (baseURL === CLOUD_WEB_URL) {
    await tagsPage.navigateTo()
    await tagsPage.clickNewTagType()
    await tagsPage.fillTagTypeName('Storage')
    await tagsPage.submitTagTypeDialog()
    await expect(tagsPage.getTagTypeCard('Storage')).toBeVisible()
    await tagsPage.clickNewTag('Storage')
    await tagsPage.fillTagName('Dairy')
    await tagsPage.submitTagDialog()
  } else {
    await seedTags(
      page,
      [{ name: 'Storage' }],
      [{ name: 'Dairy', typeIndex: 0 }],
    )
    await tagsPage.navigateTo()
  }
  const tag = tagsPage.getTagBadge('Dairy')
  await expect(tag).toBeVisible()

  // When the focus is on the tag (the unit test proves Tab reaches it)
  // and the user presses Enter
  await tag.focus()
  await expect(tag).toBeFocused()
  await page.keyboard.press('Enter')

  // Then the tag page opens, and no drag started
  await expect(page).toHaveURL(/\/settings\/household\/tags\/[^/]+$/)
  // Name input of TagInfoForm, label "Name"
  // (src/components/tag/TagInfoForm/TagInfoForm.tsx)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Dairy')
})

// The owner report of 2026-12-05: Settings › Tags sent one `ItemCountByTag`
// request per tag. Since the item counts by tag PR 2 it sends ONE
// `ItemCountsByTag` (docs/features/tags/2026-12-05-item-counts-by-tag-design.md).
// Cloud only: local mode sends no request. The counts on the badges are
// checked too, so a page that sends nothing and shows nothing cannot pass.
test('user sees every tag count on the tags page from one request', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'cloud only: local sends no request')
  const gql = makeGql(request)

  // Given three tags: Apple on 2 items, Pear on 1, Plum on none
  const { createTagType } = await gql<{ createTagType: { id: string } }>(
    `mutation ($name: String!, $color: String!) {
      createTagType(name: $name, color: $color) { id }
    }`,
    { name: 'Fruit', color: 'green' },
  )
  const tagIds: Record<string, string> = {}
  for (const name of ['Apple', 'Pear', 'Plum']) {
    const { createTag } = await gql<{ createTag: { id: string } }>(
      `mutation ($name: String!, $typeId: String!) {
        createTag(name: $name, typeId: $typeId) { id }
      }`,
      { name, typeId: createTagType.id },
    )
    tagIds[name] = createTag.id
  }
  const CREATE_ITEM = `mutation ($input: CreateItemInput!) {
    createItem(input: $input) { id }
  }`
  await gql(CREATE_ITEM, {
    input: { name: 'Crumble', tagIds: [tagIds.Apple, tagIds.Pear] },
  })
  await gql(CREATE_ITEM, { input: { name: 'Juice', tagIds: [tagIds.Apple] } })

  // And every GraphQL operation the page sends is recorded by name
  const operations: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'POST' || !req.url().endsWith('/graphql')) return
    const name = (req.postDataJSON() as { operationName?: string } | null)
      ?.operationName
    if (name) operations.push(name)
  })

  // When the user opens the tags page
  await new TagsPage(page).navigateTo()

  // Then each badge shows its count
  const tagsPage = new TagsPage(page)
  await expect(tagsPage.getTagBadge('Apple')).toHaveText('Apple (2)')
  await expect(tagsPage.getTagBadge('Pear')).toHaveText('Pear (1)')
  await expect(tagsPage.getTagBadge('Plum')).toHaveText('Plum (0)')
  await page.waitForLoadState('networkidle')

  // And the counts came from ONE request, with no per-tag request
  const count = (name: string) => operations.filter((o) => o === name).length
  test.info().annotations.push({
    type: 'count requests',
    description: `ItemCountByTag ${count('ItemCountByTag')}, ItemCountsByTag ${count('ItemCountsByTag')}`,
  })
  expect(count('ItemCountByTag')).toBe(0)
  expect(count('ItemCountsByTag')).toBe(1)
})

// The tag conversion of Add from template (catalog templates plan PR N4,
// design 10.8), seen from the Tags page: a cancel at the preview changes
// nothing; Confirm removes the converted tags and keeps the other one.
const CONVERT_TAGS: Fixture = {
  locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
  vendors: [],
  tagTypes: [{ id: 'type-composition', name: 'Composition', color: 'green' }],
  tags: [
    { id: 'tag-omega-3', name: 'Omega-3', typeId: 'type-composition' },
    { id: 'tag-carotenoids', name: 'Carotenoids', typeId: 'type-composition' },
    { id: 'tag-refined', name: 'Refined Carbs', typeId: 'type-composition' },
  ],
  items: [
    { id: 'item-salmon', name: 'Salmon', tagIds: ['tag-omega-3'] },
    {
      id: 'item-carrot',
      name: 'Carrot',
      tagIds: ['tag-carotenoids', 'tag-refined'],
    },
  ],
  stocks: [
    { itemId: 'item-salmon', location: 'HOME' },
    { itemId: 'item-carrot', location: 'HOME' },
  ],
  shelves: [],
  recipes: [],
}

test('user sees converted composition tags leave the Tags page, and a cancel changes nothing', async ({
  page,
  request,
  baseURL,
}) => {
  // Given three Composition tags, two that match a nutrient
  if (baseURL === CLOUD_WEB_URL) await seedCloudFixture(request, CONVERT_TAGS)
  else await seedLocalFixture(page, CONVERT_TAGS)
  const conversion = new TagConversionPage(page)
  const tagsPage = new TagsPage(page)

  // When the user opens the preview and goes back without confirming
  await conversion.navigateTo()
  await conversion.reviewTags()
  await conversion.openPreview()
  await conversion.back()
  await conversion.back()
  await expect(conversion.section()).toBeVisible()

  // Then the Tags page still has all three tags
  await tagsPage.navigateTo()
  await expect(tagsPage.getTagBadge('Omega-3')).toHaveText('Omega-3 (1)')
  await expect(tagsPage.getTagBadge('Carotenoids')).toHaveText(
    'Carotenoids (1)',
  )
  await expect(tagsPage.getTagBadge('Refined Carbs')).toHaveText(
    'Refined Carbs (1)',
  )

  // When the user converts the tags with the default choices
  await conversion.navigateTo()
  await conversion.reviewTags()
  await conversion.openPreview()
  await conversion.confirm()

  // Then only the kept tag is on the Tags page
  await tagsPage.navigateTo()
  await expect(tagsPage.getTagBadge('Refined Carbs')).toHaveText(
    'Refined Carbs (1)',
  )
  await expect(tagsPage.getTagBadge('Omega-3')).toHaveCount(0)
  await expect(tagsPage.getTagBadge('Carotenoids')).toHaveCount(0)
})
