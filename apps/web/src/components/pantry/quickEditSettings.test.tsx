import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createVendor,
  getItemStocks,
  upsertItemStock,
} from '@/db/operations'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The stock settings of the quick edit dialog, through the whole app and the
// real Dexie database, in LOCAL mode (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.8).
//
// The dialog's own tests prove what it hands to `onSubmit`. The hook's tests
// prove what `save` writes. This file proves that each of the FOUR pantry
// views passes the dialog's `settings` on to `save`. A view that calls
// `save(updates)` without it saves the stock and silently drops the setting,
// and every other test stays green. So each view has its own package unit
// test below.

const renderApp = (path: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

// Milk in bottles, stocked here: 1 of 6. The card reads "1 / 6 bottle".
const stockMilk = (extra: { vendorIds?: string[] } = {}) =>
  createItem(
    {
      name: 'Milk',
      tagIds: [],
      ...extra,
      targetUnit: 'package',
      packageUnit: 'bottle',
      consumeAmount: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 6,
      refillThreshold: 2,
    },
    DEFAULT_LOCATION_ID,
  )

// Flour in packs with FRACTIONAL numbers here and at a second location
// (Cabin). Turning Consumable off rounds target and refill up and drops the
// opened stock at EVERY location. Cabin is the row that proves "every": only
// the unit switch write reaches it, never the stock write of the dialog.
const stockFlourAtTwoLocations = async () => {
  const cabin = await createLocation('Cabin')
  const flour = await createItem(
    {
      name: 'Flour',
      tagIds: [],
      targetUnit: 'package',
      packageUnit: 'pack',
      consumeAmount: 0.5,
      packedQuantity: 2,
      unpackedQuantity: 0.5,
      targetQuantity: 2.5,
      refillThreshold: 1.5,
    },
    DEFAULT_LOCATION_ID,
  )
  await upsertItemStock(flour.id, cabin.id, {
    packedQuantity: 1,
    unpackedQuantity: 0.5,
    targetQuantity: 3.5,
    refillThreshold: 1.2,
  })
  return { flour, cabin }
}

const openQuickEdit = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) => {
  await user.click(
    await screen.findByRole(
      'button',
      { name: `Update quantity of ${name}` },
      APP_LOAD_WAIT,
    ),
  )
  const dialog = await screen.findByRole('dialog')
  await user.click(
    within(dialog).getByRole('button', {
      name: 'Stock settings (applies to every location)',
    }),
  )
  return dialog
}

// Presses Update, checks the confirm is the one that opened (the mechanism,
// not only the end state), and presses Apply.
const updateAndApply = async (
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
) => {
  await user.click(within(dialog).getByRole('button', { name: 'Update' }))
  const confirm = await screen.findByRole('alertdialog', {
    name: 'Change settings for all locations?',
  })
  await user.click(within(confirm).getByRole('button', { name: 'Apply' }))
  // `hidden: true`: while the confirm is open, Radix marks the quick edit
  // dialog `aria-hidden`, and a plain `queryByRole('dialog')` would not see
  // it. Without it this wait passes while both dialogs are still open.
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { hidden: true }),
    ).not.toBeInTheDocument(),
  )
}

// Milk's card link, read by its accessible name (the name, then the
// quantity text with the unit). Scoped to the CARD on purpose: the quick edit
// dialog shows the same "2 / 6 jar" text in its own stock row, so a page-wide
// text query passes while the dialog is still open, even when the setting was
// never saved.
const milkCard = (quantity: RegExp) =>
  screen.findByRole(
    'link',
    { name: new RegExp(`^Milk ${quantity.source}`) },
    APP_LOAD_WAIT,
  )

// Changes the package unit to "jar" and adds one pack, then saves.
const changeMilkToJars = async (user: ReturnType<typeof userEvent.setup>) => {
  // The card shows the stored unit first, so the later check reads a real
  // change, not an empty first paint.
  expect(await milkCard(/1 \/ 6 bottle/)).toBeInTheDocument()
  const dialog = await openQuickEdit(user, 'Milk')
  const unit = within(dialog).getByLabelText('Package Unit')
  await user.clear(unit)
  await user.type(unit, 'jar')
  await user.click(
    within(dialog).getByRole('button', { name: 'Increase packed' }),
  )
  await updateAndApply(user, dialog)
}

const expectMilkInJars = async (milkId: string) => {
  // The card reads the new unit AND the new packed amount: the setting and
  // the stock were both written.
  expect(await milkCard(/2 \/ 6 jar/)).toBeInTheDocument()
  expect((await db.items.get(milkId))?.packageUnit).toBe('jar')
}

const turnFlourOff = async (user: ReturnType<typeof userEvent.setup>) => {
  const dialog = await openQuickEdit(user, 'Flour')
  await user.click(within(dialog).getByRole('switch', { name: 'Consumable' }))
  await updateAndApply(user, dialog)
}

const expectFlourRoundedEverywhere = async (
  flourId: string,
  cabinId: string,
) => {
  await waitFor(async () =>
    expect((await db.items.get(flourId))?.consumable).toBe(false),
  )
  const rows = new Map(
    (await getItemStocks(flourId)).map((r) => [r.locationId, r]),
  )
  // Here: the numbers the dialog showed after the switch (2.5 → 3, 1.5 → 2)
  expect(rows.get(DEFAULT_LOCATION_ID)).toMatchObject({
    packedQuantity: 2,
    unpackedQuantity: 0,
    targetQuantity: 3,
    refillThreshold: 2,
  })
  // The other location: rounded up from its OWN stored numbers
  expect(rows.get(cabinId)).toMatchObject({
    packedQuantity: 1,
    unpackedQuantity: 0,
    targetQuantity: 4,
    refillThreshold: 2,
  })
}

describe('Quick edit stock settings, local', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.recipes.clear()
    await db.vendors.clear()
    await db.locations.clear()
    // Re-seed the row Dexie's `populate` hook makes on a real first open, so
    // the active location stays `DEFAULT_LOCATION_ID`.
    await ensureDefaultLocationRow()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))
  })

  describe('the pantry list', () => {
    it('user sees the stock numbers under the name of the location they edit', async () => {
      // Given Milk stocked only at Cabin, the second location, and Cabin is
      // the active location (so a heading that named the FIRST location,
      // the default one, would be wrong)
      const cabin = await createLocation('Cabin')
      await createItem(
        {
          name: 'Milk',
          tagIds: [],
          targetUnit: 'package',
          packageUnit: 'bottle',
          packedQuantity: 1,
          targetQuantity: 6,
        },
        cabin.id,
      )
      localStorage.setItem(activeLocationStorageKey('local'), cabin.id)
      const user = userEvent.setup()
      renderApp('/')

      // When the user opens the quick edit dialog of Milk
      await user.click(
        await screen.findByRole(
          'button',
          { name: 'Update quantity of Milk' },
          APP_LOAD_WAIT,
        ),
      )
      const dialog = await screen.findByRole('dialog')

      // Then the stock numbers are under "At Cabin (only this location)"
      expect(
        await within(dialog).findByRole('heading', {
          level: 3,
          name: 'At Cabin (only this location)',
        }),
      ).toBeInTheDocument()
    })

    it('user can change the package unit from the pantry and see it on the card', async () => {
      // Given Milk in bottles, 1 of 6
      const milk = await stockMilk()
      const user = userEvent.setup()
      renderApp('/')

      // When the user changes the unit to jar, adds a pack, Update, Apply
      await changeMilkToJars(user)

      // Then the card shows the new unit and the new amount
      await expectMilkInJars(milk.id)
    })

    it("user can turn Consumable off from the pantry, and another location's stock is rounded up too", async () => {
      // Given Flour with fractional numbers here and at Cabin
      const { flour, cabin } = await stockFlourAtTwoLocations()
      const user = userEvent.setup()
      renderApp('/')

      // When the user turns Consumable off, Update, Apply
      await turnFlourOff(user)

      // Then both locations hold whole numbers and no opened stock
      await expectFlourRoundedEverywhere(flour.id, cabin.id)
    })
  })

  // Review finding 1 of 2026-12-04: the switch moved first, the unit and
  // the package size typed after it. The active location was saved in
  // packs (2.5) while Cabin was converted to grams (3500).
  it('user can track Flour in grams, typing the unit and the package size after the switch, and both locations are saved in grams', async () => {
    // Given Flour in packs with no measurement unit, here and at Cabin
    const { flour, cabin } = await stockFlourAtTwoLocations()
    const user = userEvent.setup()
    renderApp('/')

    // When the user turns Track in measurement on, types g and 1000, Update,
    // Apply
    const dialog = await openQuickEdit(user, 'Flour')
    await user.click(
      within(dialog).getByRole('switch', { name: /Track in measurement/ }),
    )
    await user.type(
      within(dialog).getByLabelText('Measurement Unit', { exact: true }),
      'g',
    )
    await user.keyboard('{Escape}')
    await user.type(
      within(dialog).getByLabelText(/^Amount per Package/),
      '1000',
    )
    await updateAndApply(user, dialog)

    // Then both locations hold grams: here 2.5 packs → 2500 g, Cabin 3500 g
    await waitFor(async () =>
      expect((await db.items.get(flour.id))?.targetUnit).toBe('measurement'),
    )
    const rows = new Map(
      (await getItemStocks(flour.id)).map((r) => [r.locationId, r]),
    )
    expect(rows.get(DEFAULT_LOCATION_ID)).toMatchObject({
      unpackedQuantity: 500,
      targetQuantity: 2500,
      refillThreshold: 1500,
    })
    expect(rows.get(cabin.id)).toMatchObject({
      unpackedQuantity: 500,
      targetQuantity: 3500,
      refillThreshold: 1200,
    })
  })

  describe('a shelf page (ShelfDetailView)', () => {
    it('user can change the package unit from a shelf page and see it on the card', async () => {
      // Given Milk on a selection shelf
      const milk = await stockMilk()
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [milk.id],
      })
      const user = userEvent.setup()
      renderApp(`/?groupBy=shelf&id=${shelf.id}`)

      // When the user changes the unit to jar, adds a pack, Update, Apply
      await changeMilkToJars(user)

      // Then the card shows the new unit and the new amount
      await expectMilkInJars(milk.id)
    })

    it("user can turn Consumable off from a shelf page, and another location's stock is rounded up too", async () => {
      // Given Flour on a selection shelf, with fractional numbers here and at Cabin
      const { flour, cabin } = await stockFlourAtTwoLocations()
      const shelf = await createShelf({
        name: 'Baking',
        type: 'selection',
        order: 0,
        itemIds: [flour.id],
      })
      const user = userEvent.setup()
      renderApp(`/?groupBy=shelf&id=${shelf.id}`)

      // When the user turns Consumable off, Update, Apply
      await turnFlourOff(user)

      // Then both locations hold whole numbers and no opened stock
      await expectFlourRoundedEverywhere(flour.id, cabin.id)
    })
  })

  describe('a vendor page (VendorDetailView)', () => {
    it('user can change the package unit from a vendor page and see it on the card', async () => {
      // Given Milk sold by Costco
      const costco = await createVendor('Costco')
      const milk = await stockMilk({ vendorIds: [costco.id] })
      const user = userEvent.setup()
      renderApp(`/?groupBy=vendor&id=${costco.id}`)

      // When the user changes the unit to jar, adds a pack, Update, Apply
      await changeMilkToJars(user)

      // Then the card shows the new unit and the new amount
      await expectMilkInJars(milk.id)
    })
  })

  describe('a recipe page (RecipeDetailView)', () => {
    it('user can change the package unit from a recipe page and see it on the card', async () => {
      // Given Milk in a recipe
      const milk = await stockMilk()
      const pancakes = await createRecipe({
        name: 'Pancakes',
        items: [{ itemId: milk.id, defaultAmount: 1 }],
      })
      const user = userEvent.setup()
      renderApp(`/?groupBy=recipe&id=${pancakes.id}`)

      // When the user changes the unit to jar, adds a pack, Update, Apply
      await changeMilkToJars(user)

      // Then the card shows the new unit and the new amount
      await expectMilkInJars(milk.id)
    })
  })
})
