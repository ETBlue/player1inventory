import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { checkDialogA11y } from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import { readStockAt } from '../helpers/stockReadback'
import { newUserContext } from '../helpers/userContext'
import { ItemPage } from '../pages/ItemPage'
import { PantryPage } from '../pages/PantryPage'
import { makeGql } from '../utils/cloud'

// Stock settings in the quick edit dialog, task Q.9 (plan
// docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md).
//
// RUNS IN BOTH PROJECTS. The fixture is plain data (helpers/fixture.ts). In
// cloud this is the first real-SQL run of `applyUnitSwitch` started from the
// pantry (test 3), and of the one-write settings path (`updateItem` with a
// setting, then `upsertItemStock`).
//
// NOT IN THE NEON LIST (e2e/neonSpecs.ts). That list holds the files where the
// Neon pooler, the 52 ms per query or a lock race can change the result. Every
// test here sends one write (or two in a row: `applyUnitSwitch`, then
// `upsertItemStock`) and waits for each, with no second writer. It runs on
// Neon in the checkpoint gate.
//
// What the tests can tell apart:
// - Every setting change is read back from the BACKEND (IndexedDB in local,
//   GraphQL in cloud), not only from the page: the dialog shows a typed value
//   before any write.
// - Rice has a FRACTIONAL target at Office, the location the pantry does not
//   show. Code that converted only the active location would leave 3.5 there.
// - Tea's consume amount is 0.2, so one press gives 0.3. In JavaScript
//   0.2 + 0.1 is 0.30000000000000004, so a press with no rounding shows and
//   stores the noise. (1 → 1.1 → 1 cannot tell the two apart.)
// - The confirm is checked BEFORE the end state, so the test proves the
//   mechanism (a confirm, then Apply), not only the result.

const HOME = 'HOME'
const OFFICE = 'OFFICE'
const JAM = 'aaaaaaaa-0e5e-0000-0000-000000000001'
const RICE = 'aaaaaaaa-0e5e-0000-0000-000000000002'
const TEA = 'aaaaaaaa-0e5e-0000-0000-000000000003'
const MILK = 'aaaaaaaa-0e5e-0000-0000-000000000004'
const FLOUR = 'aaaaaaaa-0e5e-0000-0000-000000000005'

/** A household member who may change the stock here, cloud test 4. */
const MEMBER = `${E2E_SECOND_USER_ID}-quick-edit-member`

const FIXTURE: Fixture = {
  locations: [
    // Keep the default location first (e2e/CLAUDE.md, "Location order is
    // assigned differently in the two modes").
    { key: HOME, name: 'My Home', isDefault: true },
    { key: OFFICE, name: 'Office' },
  ],
  vendors: [],
  items: [
    // No package unit: the app shows "pack".
    { id: JAM, name: 'Jam' },
    { id: RICE, name: 'Rice' },
    { id: TEA, name: 'Tea', consumeAmount: 0.2 },
    {
      id: MILK,
      name: 'Milk',
      targetUnit: 'measurement',
      measurementUnit: 'ml',
      amountPerPackage: 500,
      consumeAmount: 100,
    },
    {
      id: FLOUR,
      name: 'Flour',
      targetUnit: 'measurement',
      measurementUnit: 'g',
      amountPerPackage: 1000,
      consumeAmount: 100,
    },
  ],
  stocks: [
    { itemId: JAM, location: HOME, packedQuantity: 2, targetQuantity: 4 },
    {
      itemId: RICE,
      location: HOME,
      packedQuantity: 2,
      unpackedQuantity: 0.5,
      targetQuantity: 2.5,
      refillThreshold: 1.5,
    },
    // The OTHER location: the pantry never shows it, so only the unit switch
    // write can round these numbers.
    {
      itemId: RICE,
      location: OFFICE,
      packedQuantity: 1,
      unpackedQuantity: 0.5,
      targetQuantity: 3.5,
      refillThreshold: 0.5,
    },
    { itemId: TEA, location: HOME },
    {
      itemId: MILK,
      location: HOME,
      packedQuantity: 2,
      targetQuantity: 1000,
      refillThreshold: 500,
    },
    {
      itemId: FLOUR,
      location: HOME,
      packedQuantity: 1,
      targetQuantity: 2000,
      refillThreshold: 500,
    },
  ],
  shelves: [],
  recipes: [],
}

async function seedFixture(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<Record<string, string>> {
  if (baseURL === CLOUD_WEB_URL) return seedCloudFixture(request, FIXTURE)
  return seedLocalFixture(page, FIXTURE)
}

type ItemSettings = {
  consumable: boolean
  packageUnit: string
  consumeAmount: number
}

const ITEM_SETTINGS = `query ($id: ID!) {
  item(id: $id) { consumable packageUnit consumeAmount }
}`

/** The item's three stock settings, read from the backend of this project. */
async function readItemSettings(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
): Promise<ItemSettings | undefined> {
  if (baseURL === CLOUD_WEB_URL) {
    const { item } = await makeGql(request)<{
      item: {
        consumable: boolean
        packageUnit: string | null
        consumeAmount: number
      } | null
    }>(ITEM_SETTINGS, { id: itemId })
    if (!item) return undefined
    return {
      consumable: item.consumable,
      packageUnit: item.packageUnit ?? '',
      consumeAmount: item.consumeAmount,
    }
  }
  const row = (await readRows(page, 'items')).find((r) => r.id === itemId)
  if (!row) return undefined
  return {
    // A seeded local row may have no `consumable` key: consumable (the
    // product default, `isConsumable`).
    consumable: row.consumable !== false,
    packageUnit: (row.packageUnit as string | undefined) ?? '',
    consumeAmount: row.consumeAmount as number,
  }
}

/** The unit the item is tracked in, read from the backend of this project. */
async function readTargetUnit(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
): Promise<string | undefined> {
  if (baseURL === CLOUD_WEB_URL) {
    const { item } = await makeGql(request)<{
      item: { targetUnit: string } | null
    }>('query ($id: ID!) { item(id: $id) { targetUnit } }', { id: itemId })
    return item?.targetUnit
  }
  const row = (await readRows(page, 'items')).find((r) => r.id === itemId)
  return row?.targetUnit as string | undefined
}

/** The stock numbers of one row, for a `toEqual`. */
async function stockNumbers(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  itemId: string,
  locationId: string,
) {
  const row = await readStockAt(page, request, baseURL, itemId, locationId)
  if (!row) return undefined
  return {
    packedQuantity: row.packedQuantity,
    unpackedQuantity: row.unpackedQuantity,
    targetQuantity: row.targetQuantity,
    refillThreshold: row.refillThreshold,
  }
}

function confirmText(baseURL: string | undefined): string {
  // `pantry.quickUpdate.settings.confirmCloud` / `.confirmLocal`
  return baseURL === CLOUD_WEB_URL
    ? 'Stock settings are shared by every location in this household. The change applies to all of them.'
    : 'Stock settings are shared by every location. The change applies to all of them.'
}

/** Open the quick edit dialog of `name` on the pantry, with the section open. */
async function openSettingsOf(pantry: PantryPage, name: string) {
  await pantry.clickQuickUpdate(name)
  await expect(pantry.getQuickUpdateDialog()).toBeVisible()
  await pantry.openQuickUpdateSettings()
}

/** The Info tab's Amount per Consume buttons (StockSettingsFields.tsx). */
function infoTabConsumeButton(
  page: Page,
  name: 'Decrease consume amount' | 'Increase consume amount',
): Locator {
  return page.getByRole('main').getByRole('button', { name, exact: true })
}

const contexts: BrowserContext[] = []

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    // The only cleanup of each test (E2E speed plan, decision D7). The
    // member is listed for test 4; for the other tests it has no rows.
    await cleanupCloudData(request, [MEMBER, E2E_USER_ID])
  }
})

test.afterEach(async ({ page, baseURL }) => {
  for (const context of contexts.splice(0)) await context.close()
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

test('user can change the package unit in the quick edit dialog and see it on the Info tab', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Jam, 2 packed at My Home, with no package unit
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user opens Stock settings, types "jar" and adds one packed
  await openSettingsOf(pantry, 'Jam')
  const dialog = pantry.getQuickUpdateDialog()
  // The stock numbers name the location they apply to (owner request
  // 2026-12-06)
  await expect(
    dialog.getByRole('heading', {
      name: 'At My Home (only this location)',
      exact: true,
    }),
  ).toBeVisible()
  await expect(pantry.getQuickUpdatePackageUnitInput()).toHaveValue('')
  await pantry.getQuickUpdatePackageUnitInput().fill('jar')
  // The new unit shows in the Packed label before saving
  await expect(
    dialog.getByRole('spinbutton', { name: 'Packed (jar)', exact: true }),
  ).toHaveValue('2')
  await dialog.getByRole('button', { name: 'Increase packed' }).click()
  await pantry.submitQuickUpdate()

  // Then the confirm asks first, with Cancel focused
  const confirm = pantry.getSettingsConfirmDialog()
  await expect(confirm).toBeVisible()
  await expect(confirm).toContainText(confirmText(baseURL))
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()

  // When the user applies
  await pantry.applySettingsChange()

  // Then the item has the new unit, and the stock the new packed amount
  await expect
    .poll(
      async () =>
        (await readItemSettings(page, request, baseURL, JAM))?.packageUnit,
    )
    .toBe('jar')
  await expect
    .poll(
      async () =>
        (await readStockAt(page, request, baseURL, JAM, home))?.packedQuantity,
    )
    .toBe(3)

  // And after a new page load the Info tab shows "jar"
  await page.goto(`/items/${JAM}`)
  await expect(page.locator('#packageUnit')).toHaveValue('jar')
  // And its heading says the setting applies to every location
  await expect(
    page.getByRole('heading', {
      name: 'Stock Settings (applies to every location)',
      exact: true,
    }),
  ).toBeVisible()
})

test('user can cancel the confirm and nothing is written', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Jam, with no package unit
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user types "jar", presses Update, then Cancel in the confirm
  await openSettingsOf(pantry, 'Jam')
  await pantry.getQuickUpdatePackageUnitInput().fill('jar')
  await pantry.submitQuickUpdate()
  const confirm = pantry.getSettingsConfirmDialog()
  await expect(confirm).toBeVisible()
  const cancel = confirm.getByRole('button', { name: 'Cancel' })
  await expect(cancel).toBeFocused()
  await cancel.click()

  // Then the confirm is gone, and the quick edit dialog still holds "jar"
  // (a present thing first, so the absence below is not an empty page)
  await expect(confirm).toHaveCount(0)
  await expect(pantry.getQuickUpdatePackageUnitInput()).toHaveValue('jar')
  await expect(
    pantry
      .getQuickUpdateDialog()
      .getByRole('button', { name: 'Update', exact: true }),
  ).toBeEnabled()

  // And the stored item still has no package unit
  expect(await readItemSettings(page, request, baseURL, JAM)).toEqual({
    consumable: true,
    packageUnit: '',
    consumeAmount: 1,
  })

  // And after closing the dialog and a new page load, the Info tab is empty
  await pantry
    .getQuickUpdateDialog()
    .getByRole('button', { name: 'Cancel' })
    .click()
  await expect(pantry.getQuickUpdateDialog()).toHaveCount(0)
  await page.goto(`/items/${JAM}`)
  await expect(page.locator('#packageUnit')).toBeVisible()
  await expect(page.locator('#packageUnit')).toHaveValue('')
})

test('user can turn Consumable off and the other location is rounded up too', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Rice with opened packs and fractional targets at My Home and at
  // Office
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const office = locationIds[OFFICE] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user turns Consumable off in the quick edit dialog
  await openSettingsOf(pantry, 'Rice')
  const dialog = pantry.getQuickUpdateDialog()
  const consumable = pantry.getQuickUpdateConsumableSwitch()
  await expect(consumable).toBeChecked()
  await expect(consumable).toBeEnabled()
  await consumable.click()
  await expect(consumable).not.toBeChecked()

  // Then the dialog shows whole pieces at once: one Amount row, the target
  // rounded up
  await expect(
    dialog.getByRole('spinbutton', { name: 'Amount (pack)', exact: true }),
  ).toHaveValue('2')
  await expect(pantry.getQuickUpdateTargetInput()).toHaveValue('3')
  await expect(pantry.getQuickUpdateRefillInput()).toHaveValue('2')

  // When the user presses Update
  await pantry.submitQuickUpdate()

  // Then the confirm lists Office's numbers: opened stock as text, and the
  // new Target and Refill as fields with the suggested whole numbers (shelf
  // design C29)
  const confirm = pantry.getSettingsConfirmDialog()
  await expect(confirm).toBeVisible()
  const officeRow = confirm.getByRole('row').filter({ hasText: 'Office' })
  await expect(officeRow).toContainText('0.5 → 0')
  const officeTarget = confirm.getByRole('spinbutton', {
    name: 'New target quantity at Office',
  })
  await expect(officeTarget).toHaveValue('4')
  await expect(
    confirm.getByRole('spinbutton', { name: 'New refill threshold at Office' }),
  ).toHaveValue('1')
  // And the active location's row shows the numbers of this dialog, as text
  // (C34)
  const homeRow = confirm.getByRole('row').filter({ hasText: 'My Home' })
  await expect(homeRow).toContainText('Set in the quick edit.')
  await expect(homeRow).toContainText('2.5 → 3')

  // When the user types 6 as Office's new target and applies
  await officeTarget.fill('6')
  await pantry.applySettingsChange()

  // Then the item is not consumable, and Office is in whole packs too
  await expect
    .poll(
      async () =>
        (await readItemSettings(page, request, baseURL, RICE))?.consumable,
    )
    .toBe(false)
  await expect
    .poll(() => stockNumbers(page, request, baseURL, RICE, office))
    .toEqual({
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 6,
      refillThreshold: 1,
    })
  expect(await stockNumbers(page, request, baseURL, RICE, home)).toEqual({
    packedQuantity: 2,
    unpackedQuantity: 0,
    targetQuantity: 3,
    refillThreshold: 2,
  })
})

test('location viewer sees that location read only in the confirm, and Apply is off', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'cloud mode only')
  test.setTimeout(60000)
  // Given Rice at My Home and at Office, and the owner made only a viewer at
  // Office (an owner may change their own location role, households H5c).
  // Before shelf design C33 the confirm let them press Apply, and the server
  // refused the whole write with FORBIDDEN.
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const office = locationIds[OFFICE] as string
  await makeGql(request)(
    `mutation ($locationId: ID!, $userId: ID!) {
      setLocationRole(locationId: $locationId, userId: $userId, role: viewer) {
        userId
      }
    }`,
    { locationId: office, userId: E2E_USER_ID },
  )
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user turns Consumable off and presses Update
  await openSettingsOf(pantry, 'Rice')
  await pantry.getQuickUpdateConsumableSwitch().click()
  await pantry.submitQuickUpdate()

  // Then Office is text with the reason, and Apply is off
  const confirm = pantry.getSettingsConfirmDialog()
  const officeRow = confirm.getByRole('row').filter({ hasText: 'Office' })
  await expect(officeRow).toContainText(
    'You can view this location, but not change it.',
  )
  await expect(officeRow).toContainText('3.5 → 4')
  await expect(
    confirm.getByRole('spinbutton', { name: 'New target quantity at Office' }),
  ).toHaveCount(0)
  await expect(
    confirm.getByRole('button', { name: 'Apply', exact: true }),
  ).toBeDisabled()

  // And nothing was written: Rice is still consumable, Office unchanged
  expect(
    (await readItemSettings(page, request, baseURL, RICE))?.consumable,
  ).toBe(true)
  expect(await stockNumbers(page, request, baseURL, RICE, office)).toEqual({
    packedQuantity: 1,
    unpackedQuantity: 0.5,
    targetQuantity: 3.5,
    refillThreshold: 0.5,
  })
  expect(
    (await stockNumbers(page, request, baseURL, RICE, home))?.targetQuantity,
  ).toBe(2.5)
})

test('household member sees the stock settings read only', async ({
  browser,
  request,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'cloud mode only')
  test.setTimeout(60000)
  // Given the owner's household with Jam at My Home, and a household member
  // who participates at My Home. The member is added BEFORE their first
  // request (the 409 rule of `addHouseholdMember`).
  const locationIds = await seedCloudFixture(request, FIXTURE)
  const home = locationIds[HOME] as string
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'participant' }],
  })
  const context = await newUserContext(browser, MEMBER, [
    { name: 'active-location-id:cloud', value: home },
  ])
  contexts.push(context)
  const page = await context.newPage()
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the member opens the quick edit dialog and its Stock settings
  await openSettingsOf(pantry, 'Jam')

  // Then the three settings are read only, with the note
  await expect(
    pantry
      .getQuickUpdateDialog()
      .getByText('Only a household owner or manager can change this.'),
  ).toBeVisible()
  await expect(pantry.getQuickUpdateConsumableSwitch()).toBeDisabled()
  await expect(pantry.getQuickUpdatePackageUnitInput()).toHaveAttribute(
    'readonly',
    '',
  )
  await expect(pantry.getQuickUpdateConsumeAmountInput()).toHaveAttribute(
    'readonly',
    '',
  )
  await expect(
    pantry.getQuickUpdateConsumeAmountButton('Increase consume amount'),
  ).toBeDisabled()

  // And the member can still change the stock: no confirm, and it is saved
  await pantry
    .getQuickUpdateDialog()
    .getByRole('button', { name: 'Increase packed' })
    .click()
  await pantry.submitQuickUpdate()
  await expect(pantry.getSettingsConfirmDialog()).toHaveCount(0)
  await expect(pantry.getQuickUpdateDialog()).toHaveCount(0)
  await expect
    .poll(
      async () =>
        (await readStockAt(page, request, baseURL, JAM, home))?.packedQuantity,
    )
    .toBe(3)
  expect(
    (await readItemSettings(page, request, baseURL, JAM))?.packageUnit,
  ).toBe('')
})

test('user can step the consume amount by 0.1 on the Info tab and in the quick edit dialog', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(90000)
  // Given Tea, consume amount 0.2, and Milk, tracked in ml with 500 per bottle
  // and a consume amount of 100
  await seedFixture(page, request, baseURL)
  const itemPage = new ItemPage(page)
  const pantry = new PantryPage(page)

  // When the user presses + once on Tea's Info tab and saves
  await page.goto(`/items/${TEA}`)
  await expect(itemPage.getConsumeAmountInput()).toHaveValue('0.2')
  await infoTabConsumeButton(page, 'Increase consume amount').click()
  await expect(itemPage.getConsumeAmountInput()).toHaveValue('0.3')
  await itemPage.saveExisting()

  // Then the stored value is exactly 0.3, and a new page load shows 0.3
  await expect
    .poll(
      async () =>
        (await readItemSettings(page, request, baseURL, TEA))?.consumeAmount,
    )
    .toBe(0.3)
  await page.reload()
  await expect(itemPage.getConsumeAmountInput()).toHaveValue('0.3')

  // When the user presses − once in the quick edit dialog, Update, Apply
  await pantry.navigateTo()
  await openSettingsOf(pantry, 'Tea')
  await expect(pantry.getQuickUpdateConsumeAmountInput()).toHaveValue('0.3')
  await pantry
    .getQuickUpdateConsumeAmountButton('Decrease consume amount')
    .click()
  await expect(pantry.getQuickUpdateConsumeAmountInput()).toHaveValue('0.2')
  await pantry.submitQuickUpdate()
  await expect(pantry.getSettingsConfirmDialog()).toBeVisible()
  await pantry.applySettingsChange()

  // Then the stored value is exactly 0.2, and the Info tab shows 0.2
  await expect
    .poll(
      async () =>
        (await readItemSettings(page, request, baseURL, TEA))?.consumeAmount,
    )
    .toBe(0.2)
  await page.goto(`/items/${TEA}`)
  await expect(itemPage.getConsumeAmountInput()).toHaveValue('0.2')

  // When the user presses + once on Milk's Info tab (500 ml per bottle: one
  // step is a tenth of a bottle, 50 ml) and saves
  await page.goto(`/items/${MILK}`)
  await expect(itemPage.getConsumeAmountInput()).toHaveValue('100')
  await infoTabConsumeButton(page, 'Increase consume amount').click()
  await expect(itemPage.getConsumeAmountInput()).toHaveValue('150')
  await itemPage.saveExisting()

  // Then the stored value is 150
  await expect
    .poll(
      async () =>
        (await readItemSettings(page, request, baseURL, MILK))?.consumeAmount,
    )
    .toBe(150)
})

test('user can type a consume amount in the quick edit dialog and press + right away', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Tea, consume amount 0.2 (one step is 0.1)
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await openSettingsOf(pantry, 'Tea')
  const input = pantry.getQuickUpdateConsumeAmountInput()
  const increase = pantry.getQuickUpdateConsumeAmountButton(
    'Increase consume amount',
  )

  // Then the field lines up with its two buttons (size="sm": the input keeps
  // the stepper's height, though `inputProps.className` replaces its classes)
  const boxes = await Promise.all(
    [
      pantry.getQuickUpdateConsumeAmountButton('Decrease consume amount'),
      input,
      increase,
    ].map((locator) => locator.boundingBox()),
  )
  const [decreaseBox, inputBox, increaseBox] = boxes.map((box) => {
    if (!box) throw new Error('a consume amount control has no box')
    return box
  }) as [
    { x: number; y: number; height: number; width: number },
    { x: number; y: number; height: number; width: number },
    { x: number; y: number; height: number; width: number },
  ]
  for (const box of [decreaseBox, increaseBox]) {
    expect(Math.abs(box.y - inputBox.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.height - inputBox.height)).toBeLessThanOrEqual(1)
  }
  expect(decreaseBox.x).toBeLessThan(inputBox.x)
  expect(increaseBox.x).toBeGreaterThan(inputBox.x)

  // When the user types 0.25 and presses + while the field still has focus.
  // In a real browser the press first takes focus from the field, and the
  // field settles the typed number (jsdom does not do this).
  await input.fill('0.25')
  await expect(input).toBeFocused()
  await increase.click()

  // Then + steps from the typed number, with no digit lost
  await expect(input).toHaveValue('0.35')

  // When the user empties the field and presses + right away
  await input.fill('')
  await increase.click()

  // Then the empty field settled to 0 first, so + gives one step: 0.1
  // (the dialog does not promise "steps from the last number")
  await expect(input).toHaveValue('0.1')
})

// Quick edit settings UX (owner requests of 2026-12-04, design
// docs/features/items/2026-12-04-quick-edit-settings-ux-design.md). Until
// then Consumable was locked here for an item tracked in a measurement unit
// (owner decision P1).
test('user can turn Consumable off for an item tracked in grams, and sees the converted amounts first', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Flour, tracked in grams, 1000 g per pack, target 2000 g
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user turns Consumable off in the quick edit dialog
  await openSettingsOf(pantry, 'Flour')
  const consumable = pantry.getQuickUpdateConsumableSwitch()
  await expect(consumable).toBeEnabled()
  await consumable.click()

  // Then the dialog counts whole packs at once: 2000 g → 2, 500 g → 1
  await expect(pantry.getQuickUpdateTargetInput()).toHaveValue('2')
  await expect(pantry.getQuickUpdateRefillInput()).toHaveValue('1')

  // When the user presses Update
  await pantry.submitQuickUpdate()

  // Then the confirm says what changes, grouped (owner request 6), and the
  // conversion line, before anything is written
  const confirm = pantry.getSettingsConfirmDialog()
  await expect(confirm).toBeVisible()
  await expect(
    confirm.getByRole('heading', {
      // Since 2026-12-06 each group heading says its scope
      name: 'Stock Settings (applies to every location)',
      level: 3,
      // `exact`: "Advanced Stock Settings" contains "Stock Settings"
      exact: true,
    }),
  ).toBeVisible()
  // (the item also moves to packs, so Track in measurement changes too)
  await expect(confirm.getByRole('listitem')).toHaveText([
    'Consumable',
    'Amount per Consume',
    'Track in measurement',
  ])
  await expect(
    confirm.getByRole('heading', {
      name: 'Advanced Stock Settings (applies to every location)',
      level: 3,
    }),
  ).toBeVisible()
  await expect(confirm).toContainText('Now counting whole pack.')
  expect(await readTargetUnit(page, request, baseURL, FLOUR)).toBe(
    'measurement',
  )

  // When the user applies
  await pantry.applySettingsChange()

  // Then the item is not consumable and tracked in packs, and My Home holds
  // whole packs
  await expect
    .poll(() => readTargetUnit(page, request, baseURL, FLOUR))
    .toBe('package')
  expect(
    (await readItemSettings(page, request, baseURL, FLOUR))?.consumable,
  ).toBe(false)
  await expect
    .poll(() => stockNumbers(page, request, baseURL, FLOUR, home))
    .toEqual({
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
    })
})

test('user can stop tracking an item in ml in the Advanced section, and the numbers convert', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Milk, tracked in ml, 500 ml per bottle, target 1000 ml
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user opens the Stock settings, the Advanced section shows too:
  // its heading is a plain heading, and Stock settings is the only fold
  // (owner request 2026-12-06)
  await openSettingsOf(pantry, 'Milk')
  const dialog = pantry.getQuickUpdateDialog()
  await expect(pantry.getQuickUpdateAdvancedHeading()).toBeVisible()
  // (by ROLE, not `button[aria-expanded]`: the expiration mode select is a
  // `<button role="combobox" aria-expanded>`, and it is not a fold)
  await expect(dialog.getByRole('button', { expanded: true })).toHaveCount(1)
  await expect(dialog.getByRole('button', { expanded: false })).toHaveCount(0)
  await expect(
    dialog.getByRole('button', {
      name: 'Advanced Stock Settings (applies to every location)',
    }),
  ).toHaveCount(0)

  // And the user turns Track in measurement off
  const track = dialog.getByRole('switch', { name: /Track in measurement/ })
  await expect(track).toBeChecked()
  await track.click()

  // Then the dialog's numbers are in packs: 1000 ml → 2, 500 ml → 1
  await expect(pantry.getQuickUpdateTargetInput()).toHaveValue('2')
  await expect(pantry.getQuickUpdateRefillInput()).toHaveValue('1')

  // When the user presses Update, the confirm lists the field under the
  // Advanced group, and the user applies
  await pantry.submitQuickUpdate()
  const confirm = pantry.getSettingsConfirmDialog()
  await expect(
    confirm.getByRole('heading', {
      name: 'Advanced Stock Settings (applies to every location)',
    }),
  ).toBeVisible()
  await expect(
    confirm.getByRole('listitem').filter({ hasText: 'Track in measurement' }),
  ).toBeVisible()
  await pantry.applySettingsChange()

  // Then the item is tracked in packs, and My Home holds the dialog's
  // numbers
  await expect
    .poll(() => readTargetUnit(page, request, baseURL, MILK))
    .toBe('package')
  await expect
    .poll(() => stockNumbers(page, request, baseURL, MILK, home))
    .toEqual({
      packedQuantity: 2,
      unpackedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
    })
})

// Review finding 1 of 2026-12-04: the switch moves first, the measurement
// unit and the package size are typed after it. Until the fix the dialog
// converted its own numbers only when the switch moved (with no package size
// then, so not at all), and My Home was saved as 2.5 g while Office was
// converted to 3500 g.
test('user can track an item in grams, typing the unit and the package size after the switch, and both locations are saved in grams', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  // Given Rice in packs, with no measurement unit and no package size:
  // target 2.5 at My Home and 3.5 at Office
  const locationIds = await seedFixture(page, request, baseURL)
  const home = locationIds[HOME] as string
  const office = locationIds[OFFICE] as string
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user turns Track in measurement on, then types g and 1000
  await openSettingsOf(pantry, 'Rice')
  const dialog = pantry.getQuickUpdateDialog()
  await dialog.getByRole('switch', { name: /Track in measurement/ }).click()
  await dialog.getByLabel('Measurement Unit', { exact: true }).fill('g')
  const amount = dialog.getByLabel(/^Amount per Package/)
  // (the click also closes the unit suggestion list)
  await amount.click()
  await amount.fill('1000')

  // Then the dialog shows the target in grams before Update
  await expect(pantry.getQuickUpdateTargetInput()).toHaveValue('2500')

  // When the user presses Update and applies
  await pantry.submitQuickUpdate()
  await expect(pantry.getSettingsConfirmDialog()).toBeVisible()
  await pantry.applySettingsChange()

  // Then the item is tracked in grams, and BOTH locations hold grams
  await expect
    .poll(() => readTargetUnit(page, request, baseURL, RICE))
    .toBe('measurement')
  await expect
    .poll(() => stockNumbers(page, request, baseURL, RICE, home))
    .toEqual({
      packedQuantity: 2,
      unpackedQuantity: 500,
      targetQuantity: 2500,
      refillThreshold: 1500,
    })
  expect(await stockNumbers(page, request, baseURL, RICE, office)).toEqual({
    packedQuantity: 1,
    unpackedQuantity: 500,
    targetQuantity: 3500,
    refillThreshold: 500,
  })
})

test('user can reach Update on a phone with the Stock settings open', async ({
  page,
  request,
  baseURL,
}) => {
  // Given a phone, 390×844
  await page.setViewportSize({ width: 390, height: 844 })
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // When the user opens Milk's Stock settings (the Advanced section shows
  // with them)
  await openSettingsOf(pantry, 'Milk')
  const dialog = pantry.getQuickUpdateDialog()

  // Then the dialog fits the screen
  const box = await dialog.boundingBox()
  expect(box?.height ?? 0).toBeLessThanOrEqual(844)
  // And Update is on screen
  const update = dialog.getByRole('button', { name: 'Update', exact: true })
  await expect(update).toBeInViewport()
  // And the last field can be scrolled to, with Update still on screen
  const warning = dialog.locator('#quickUpdateExpirationMode')
  await warning.scrollIntoViewIfNeeded()
  await expect(warning).toBeInViewport()
  await expect(update).toBeInViewport()
})

async function scanSettingsDialog(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)

  // Desktop: the quick edit dialog with the section open
  await pantry.navigateTo()
  await openSettingsOf(pantry, 'Jam')
  await expect(pantry.getQuickUpdatePackageUnitInput()).toBeVisible()
  await injectAxe(page)
  await checkDialogA11y(page, '[role="dialog"]')

  // A phone, 390×844: the dialog body scrolls, so the last field and Update
  // can both be reached
  await page.setViewportSize({ width: 390, height: 844 })
  // The last field is the Advanced section's expiration mode (it shows with
  // the Stock settings: since 2026-12-06 it does not fold on its own)
  const lastField = pantry
    .getQuickUpdateDialog()
    .locator('#quickUpdateExpirationMode')
  await lastField.scrollIntoViewIfNeeded()
  await expect(lastField).toBeInViewport()
  await expect(
    pantry
      .getQuickUpdateDialog()
      .getByRole('button', { name: 'Update', exact: true }),
  ).toBeInViewport()
  await checkDialogA11y(page, '[role="dialog"]')
}

async function scanSettingsConfirm(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  await seedFixture(page, request, baseURL)
  const pantry = new PantryPage(page)
  await pantry.navigateTo()

  // The confirm with its location table: Rice goes non-consumable
  await openSettingsOf(pantry, 'Rice')
  await pantry.getQuickUpdateConsumableSwitch().click()
  await pantry.submitQuickUpdate()
  const confirm = pantry.getSettingsConfirmDialog()
  await expect(
    confirm.getByRole('row').filter({ hasText: 'Office' }),
  ).toBeVisible()
  // With the number fields (shelf design C29)
  const officeTarget = confirm.getByRole('spinbutton', {
    name: 'New target quantity at Office',
  })
  await expect(officeTarget).toHaveValue('4')
  await injectAxe(page)
  await checkDialogA11y(page, '[role="alertdialog"]')

  // And with a field error
  await officeTarget.fill('1.5')
  await expect(
    confirm.getByText('Enter a whole number, 0 or more.'),
  ).toBeVisible()
  await checkDialogA11y(page, '[role="alertdialog"]')
}

test('user can use the quick edit stock settings without accessibility violations', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  await scanSettingsDialog(page, request, baseURL)
})

test('user can use the stock settings confirm without accessibility violations', async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000)
  await scanSettingsConfirm(page, request, baseURL)
})

test.describe('dark mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('theme-preference', 'dark')
    })
  })

  test('user can use the quick edit stock settings in dark mode without accessibility violations', async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(60000)
    await scanSettingsDialog(page, request, baseURL)
  })

  test('user can use the stock settings confirm in dark mode without accessibility violations', async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(60000)
    await scanSettingsConfirm(page, request, baseURL)
  })
})
