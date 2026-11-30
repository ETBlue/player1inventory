// The unit suggestions on the item Info tab (catalog names, plan task F.3).
// A pick sets the unit in BOTH languages, the form becomes dirty, and Save
// stores both. Local mode, through the real route and Dexie. Task F.4 adds
// the unit switch: a picked unit is stored by the same Dexie transaction that
// converts every location's numbers.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  getItem,
  getItemStocks,
  upsertItemStock,
} from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

function renderInfoTab(itemId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const history = createMemoryHistory({ initialEntries: [`/items/${itemId}`] })
  const router = createRouter({ routeTree, history })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

async function createPlainItem() {
  return createItem({
    names: { en: 'Milk', tw: '牛奶' },
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    consumeAmount: 1,
    tagIds: [],
  })
}

describe('unit suggestions on the item Info tab', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    sessionStorage.clear()
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user picks a package unit and Save stores both languages', async () => {
    // Given an EN app and an item with no package unit
    const user = userEvent.setup()
    const item = await createPlainItem()
    renderInfoTab(item.id)
    const field = await screen.findByRole('combobox', {
      name: /^package unit$/i,
    })
    const save = await screen.findByRole('button', { name: /^save$/i })
    expect(save).toBeDisabled()

    // When the user types "piece" and picks "piece · 顆"
    await user.type(field, 'piece')
    await user.click(screen.getByRole('option', { name: 'piece · 顆' }))

    // Then Save is on (the form is dirty), and Save stores both languages
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    await waitFor(async () => {
      const stored = await getItem(item.id)
      expect(stored?.packageUnitNames).toEqual({ en: 'piece', tw: '顆' })
    })
  })

  it('user picks a measurement unit with the keyboard in a TW app, and Save stores both languages', async () => {
    // Given a TW app and an item tracked in packages
    await i18n.changeLanguage('tw')
    const user = userEvent.setup()
    const item = await createPlainItem()
    renderInfoTab(item.id)
    const save = await screen.findByRole('button', {
      name: i18n.t('common.save'),
    })

    // When the user turns on tracking in a measurement unit, types 毫升,
    // picks the row with the keyboard, and gives an amount per package
    await user.click(
      await screen.findByRole('switch', {
        name: new RegExp(i18n.t('items.form.trackInMeasurement.label')),
      }),
    )
    const field = screen.getByRole('combobox', {
      name: new RegExp(`^${i18n.t('items.form.measurementUnit.label')}$`),
    })
    await user.type(field, '毫升')
    await user.keyboard('{ArrowDown}{Enter}')
    await user.type(
      screen.getByLabelText(
        new RegExp(i18n.t('items.form.amountPerPackage.label')),
      ),
      '1000',
    )

    // Then the field shows 毫升, and Save stores both languages
    expect(field).toHaveValue('毫升')
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    // The unit switch asks to convert the stock numbers first
    await user.click(
      await screen.findByRole('button', {
        name: i18n.t('items.detail.recipeAdjustDialog.updateButton'),
      }),
    )
    await waitFor(async () => {
      const stored = await getItem(item.id)
      expect(stored?.measurementUnitNames).toEqual({ en: 'mL', tw: '毫升' })
    })
  })
})

describe(
  'a picked unit in a unit switch on the item Info tab',
  APP_TEST_TIMEOUT,
  () => {
    beforeEach(async () => {
      await db.items.clear()
      await db.itemStocks.clear()
      await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
      sessionStorage.clear()
    })

    // Two locations with DIFFERENT numbers, so "every location converted"
    // cannot pass by converting one row or copying one row over the other.
    async function stockTwoLocations(
      itemId: string,
      home: { targetQuantity: number; refillThreshold: number },
      cabin: { targetQuantity: number; refillThreshold: number },
    ) {
      const cabinLocation = await createLocation('Cabin')
      await upsertItemStock(itemId, DEFAULT_LOCATION_ID, home)
      await upsertItemStock(itemId, cabinLocation.id, cabin)
      return cabinLocation.id
    }

    async function stockByLocation(itemId: string) {
      const rows = await getItemStocks(itemId)
      return new Map(rows.map((row) => [row.locationId, row]))
    }

    async function confirmSwitch(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('button', { name: /^save$/i }))
      const dialog = await screen.findByRole('alertdialog')
      await user.click(
        within(dialog).getByRole('button', { name: /update & save/i }),
      )
    }

    it('user switches to a picked measurement unit, and both locations are converted and both unit names stored', async () => {
      // Given an item tracked in packages (500 per pack), with no measurement
      // unit, stocked in two locations
      const user = userEvent.setup()
      const item = await createItem({
        names: { en: 'Flour', tw: '麵粉' },
        packageUnit: 'pack',
        amountPerPackage: 500,
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      const cabinId = await stockTwoLocations(
        item.id,
        { targetQuantity: 2, refillThreshold: 1 },
        { targetQuantity: 6, refillThreshold: 3 },
      )
      renderInfoTab(item.id)

      // When the user tracks in a measurement unit, picks "mL · 毫升", and
      // confirms the conversion
      await user.click(
        await screen.findByRole('switch', { name: /track in measurement/i }),
      )
      const field = screen.getByRole('combobox', {
        name: /^measurement unit$/i,
      })
      await user.type(field, 'mL')
      await user.click(await screen.findByRole('option', { name: 'mL · 毫升' }))
      await confirmSwitch(user)

      // Then the item stores the unit in both languages
      await waitFor(async () => {
        const stored = await getItem(item.id)
        expect(stored?.targetUnit).toBe('measurement')
        expect(stored?.measurementUnitNames).toEqual({ en: 'mL', tw: '毫升' })
      })
      // And both locations are converted, each from its own numbers
      const rows = await stockByLocation(item.id)
      expect(rows.get(DEFAULT_LOCATION_ID)).toMatchObject({
        targetQuantity: 1000,
        refillThreshold: 500,
      })
      expect(rows.get(cabinId)).toMatchObject({
        targetQuantity: 3000,
        refillThreshold: 1500,
      })
    })

    it('user switches back to packages with a new picked package unit, and the new unit map is stored', async () => {
      // Given flour tracked in grams (500 g per pack), with the package unit
      // "pack" (EN only), stocked in two locations
      const user = userEvent.setup()
      const item = await createItem({
        names: { en: 'Flour', tw: '麵粉' },
        packageUnit: 'pack',
        measurementUnit: 'g',
        amountPerPackage: 500,
        targetUnit: 'measurement',
        consumeAmount: 100,
        tagIds: [],
      })
      const cabinId = await stockTwoLocations(
        item.id,
        { targetQuantity: 1000, refillThreshold: 500 },
        { targetQuantity: 3000, refillThreshold: 1000 },
      )
      renderInfoTab(item.id)

      // When the user tracks in packages, picks "bottle · 瓶" as the package
      // unit, and confirms the conversion
      await user.click(
        await screen.findByRole('switch', { name: /track in measurement/i }),
      )
      const field = screen.getByRole('combobox', { name: /^package unit$/i })
      await user.clear(field)
      await user.type(field, 'bottle')
      await user.click(
        await screen.findByRole('option', { name: 'bottle · 瓶' }),
      )
      await confirmSwitch(user)

      // Then the item stores the new package unit in both languages
      await waitFor(async () => {
        const stored = await getItem(item.id)
        expect(stored?.targetUnit).toBe('package')
        expect(stored?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
      })
      // And both locations are converted from grams to packages
      const rows = await stockByLocation(item.id)
      expect(rows.get(DEFAULT_LOCATION_ID)).toMatchObject({
        targetQuantity: 2,
        refillThreshold: 1,
      })
      expect(rows.get(cabinId)).toMatchObject({
        targetQuantity: 6,
        refillThreshold: 2,
      })
    })
  },
)
