import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readStockAt } from '../helpers/stockReadback'
import { ItemPage } from '../pages/ItemPage'
import { MoveStockDialogPage } from '../pages/MoveStockDialogPage'
import { PantryPage } from '../pages/PantryPage'
import { StockPagerPage } from '../pages/StockPagerPage'

// Move stock (plan M2): the Move… button in the Pantry quick edit dialog and
// on the item Stock tab, in both modes. The date rules and the refusals are
// in the unit tests (`operations.moveStock.test.ts`, the dialog stories) and
// in `move-stock-api.spec.ts` (server).
//
// Three locations: Water is at My Home and Car. Office never held it. Car
// must not change in any test: a move that wrote the wrong row fails there.
// Rice is stocked at My Home with 0 and at Car with 2: My Home can only take
// some in (the "into" direction, owner request 2027-01-01).

const WATER = 'item-water'
const RICE = 'item-rice'

const FIXTURE: Fixture = {
  locations: [
    { key: 'HOME', name: 'My Home', isDefault: true },
    { key: 'OFFICE', name: 'Office' },
    { key: 'CAR', name: 'Car' },
  ],
  vendors: [],
  items: [
    { id: WATER, name: 'Water' },
    { id: RICE, name: 'Rice' },
  ],
  stocks: [
    {
      itemId: WATER,
      location: 'HOME',
      packedQuantity: 6,
      targetQuantity: 6,
      refillThreshold: 2,
      isActive: true,
    },
    {
      itemId: WATER,
      location: 'CAR',
      packedQuantity: 3,
      targetQuantity: 4,
      refillThreshold: 1,
      isActive: true,
    },
    {
      itemId: RICE,
      location: 'HOME',
      packedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
      isActive: true,
    },
    {
      itemId: RICE,
      location: 'CAR',
      packedQuantity: 2,
      targetQuantity: 2,
      refillThreshold: 1,
      isActive: true,
    },
  ],
  shelves: [],
  recipes: [],
}

async function seed(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<Record<string, string>> {
  if (baseURL === CLOUD_WEB_URL) return seedCloudFixture(request, FIXTURE)
  return seedLocalFixture(page, FIXTURE)
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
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

test.describe('move stock between locations — items', () => {
  test('user can move stock to a new location from quick edit', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given 6 bottles of Water at My Home, 3 at Car, none at Office
    const ids = await seed(page, request, baseURL)
    const home = ids.HOME as string
    const office = ids.OFFICE as string
    const car = ids.CAR as string
    const pantry = new PantryPage(page)
    const move = new MoveStockDialogPage(page)
    await pantry.navigateTo()

    // When the user opens quick edit and presses Move…
    await pantry.clickQuickUpdate('Water')
    await move.getMoveButton('Water', 'My Home').click()

    // And moves 2 bottles to Office, with a target of 2
    await move.pickTarget('Office')
    await move.increasePacked(2)
    await expect(move.getTargetQuantityInput()).toHaveValue('0')
    await move.getTargetQuantityInput().fill('2')
    await move.submit()

    // Then both dialogs close
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // And My Home keeps 4, Office has 2 with its target, Car did not change
    await expect
      .poll(
        async () =>
          (await readStockAt(page, request, baseURL, WATER, home))
            ?.packedQuantity,
      )
      .toBe(4)
    const atOffice = await readStockAt(page, request, baseURL, WATER, office)
    expect(atOffice?.packedQuantity).toBe(2)
    expect(atOffice?.targetQuantity).toBe(2)
    expect(
      (await readStockAt(page, request, baseURL, WATER, car))?.packedQuantity,
    ).toBe(3)

    // And the My Home log names where the stock went
    const item = new ItemPage(page)
    await page.goto(`/items/${WATER}/log`)
    await expect(
      item.getLogEntries().filter({ hasText: 'Moved to Office' }),
    ).toHaveCount(1)
  })

  test('user can move stock into the picked place from quick edit', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given Rice at My Home with 0 packs, 2 at Car, none at Office
    const ids = await seed(page, request, baseURL)
    const home = ids.HOME as string
    const office = ids.OFFICE as string
    const car = ids.CAR as string
    const pantry = new PantryPage(page)
    const move = new MoveStockDialogPage(page)
    await pantry.navigateTo()

    // When the user opens quick edit of Rice at My Home and presses Move…
    // (shown although My Home holds none: Car holds some)
    await pantry.clickQuickUpdate('Rice')
    await move.getMoveButton('Rice', 'My Home').click()

    // And moves 2 packs from Car into My Home
    await move.pickSource('Car')
    await move.increasePacked(2)
    await move.submit()

    // Then both dialogs close
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // And My Home has 2, Car has 0, and Office still never held Rice
    await expect
      .poll(
        async () =>
          (await readStockAt(page, request, baseURL, RICE, home))
            ?.packedQuantity,
      )
      .toBe(2)
    expect(
      (await readStockAt(page, request, baseURL, RICE, car))?.packedQuantity,
    ).toBe(0)
    expect(await readStockAt(page, request, baseURL, RICE, office)).toBeFalsy()

    // And the My Home log names where the stock came from
    const item = new ItemPage(page)
    await page.goto(`/items/${RICE}/log`)
    await expect(
      item.getLogEntries().filter({ hasText: 'Moved from Car' }),
    ).toHaveCount(1)
  })

  test('user can move stock from another location page of the Stock tab', async ({
    page,
    request,
    baseURL,
  }) => {
    // Given the Stock tab of Water, on the Car page
    const ids = await seed(page, request, baseURL)
    const home = ids.HOME as string
    const car = ids.CAR as string
    const pager = new StockPagerPage(page)
    const move = new MoveStockDialogPage(page)
    await pager.navigateTo(WATER)
    await pager.goToLocation('Car')

    // When the user moves 1 bottle from Car to My Home
    await move.getMoveButton('Water', 'Car').click()
    await move.pickTarget('My Home')
    await move.increasePacked(1)
    await move.submit()
    await expect(move.getDialog()).toHaveCount(0)

    // Then Car has 2 and My Home has 7
    await expect
      .poll(
        async () =>
          (await readStockAt(page, request, baseURL, WATER, car))
            ?.packedQuantity,
      )
      .toBe(2)
    expect(
      (await readStockAt(page, request, baseURL, WATER, home))?.packedQuantity,
    ).toBe(7)

    // And the Car page shows the new amount without a reload
    await expect(new ItemPage(page).getPackedQuantityInput()).toHaveValue('2')

    // And the My Home log (the active location) names where it came from
    await page.goto(`/items/${WATER}/log`)
    await expect(
      new ItemPage(page).getLogEntries().filter({ hasText: 'Moved from Car' }),
    ).toHaveCount(1)
  })
})
