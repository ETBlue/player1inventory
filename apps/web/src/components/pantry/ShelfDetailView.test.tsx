import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
  upsertItemStock,
} from '@/db/operations'
import { activeLocationStorageKey } from '@/hooks/useActiveLocation'
import i18n from '@/i18n'
import { createInAddItemDialog } from '@/test/addItemDialog'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import { renderWithRouter } from '@/test/utils'
import { DEFAULT_LOCATION_ID, TagColor } from '@/types'
import { ShelfDetailView } from './ShelfDetailView'

// `useUpdateItem` is replaced by a spy so the assertion can read the exact
// `{ id, updates }` payload the view builds — what is under test is the view's
// forwarding of the dialog's `onSubmit` fields, not what Dexie does afterwards.
const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }))

// Mocked in `@/hooks/useItems`, not in the `@/hooks` barrel: the view saves
// through `useQuickUpdateSave`, which imports `./useItems` directly, so a
// barrel mock would not reach it.
vi.mock('@/hooks/useItems', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useItems')>()
  return {
    ...actual,
    useUpdateItem: () => ({ mutateAsync, mutate: vi.fn(), isPending: false }),
  }
})

// A spy on the real local-mode write behind `useApplyShelfFilterPicks`
// (`applyShelfFilterPicksBatch`), wrapping rather than replacing it — the
// filter-shelf picker tests below want to assert on the exact
// `{ itemId, addTagIds, addVendorIds }` payload AND on the real Dexie
// mutation actually landing (the row leaving the tail), not one or the
// other.
const { applyPicksSpy } = vi.hoisted(() => ({ applyPicksSpy: vi.fn() }))

// A gate on `getShelf` — the query behind `useShelfQuery()`, which is where the
// view reads `shelf.itemIds` from. NOT `listShelves`: that one backs
// `['shelves']`, which the same prefix invalidation also matches, but gating it
// would leave `['shelves', id]` free to refetch — so `shelf.itemIds` would
// already be fresh and Milk would have left the tail before the assertion could
// look at it. Holding a REFETCH open (the gate stays off until a test turns it
// on, so the initial load is untouched) is what makes "the invalidation has not
// landed yet" an observable state rather than a millisecond nobody can assert
// on.
const { shelfGate } = vi.hoisted(() => ({
  shelfGate: {
    hold: false,
    release: null as null | (() => void),
  },
}))

// A gate on `getItemStocks` (the read behind `useItemStocks`), for "Add stays
// off while the stock rows load" (shelf consumable task B.6). Off unless a
// test turns it on.
const { stockGate } = vi.hoisted(() => ({
  stockGate: {
    hold: false,
    release: null as null | (() => void),
  },
}))

// A gate on `getRecipes` (the read behind `useRecipes`), for "Add stays off
// while the recipes load" (shelf consumable C28, the B.6 review). Off unless
// a test turns it on. A test turns it on BEFORE the view renders, so the
// FIRST read waits.
const { recipeGate } = vi.hoisted(() => ({
  recipeGate: {
    hold: false,
    release: null as null | (() => void),
  },
}))

vi.mock('@/db/operations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/operations')>()
  return {
    ...actual,
    getRecipes: async () => {
      if (recipeGate.hold) {
        await new Promise<void>((resolve) => {
          recipeGate.release = resolve
        })
      }
      return actual.getRecipes()
    },
    getItemStocks: async (itemId: string) => {
      if (stockGate.hold) {
        await new Promise<void>((resolve) => {
          stockGate.release = resolve
        })
      }
      return actual.getItemStocks(itemId)
    },
    getShelf: async (id: string) => {
      if (shelfGate.hold) {
        await new Promise<void>((resolve) => {
          shelfGate.release = resolve
        })
      }
      return actual.getShelf(id)
    },
    applyShelfFilterPicksBatch: async (
      input: Parameters<typeof actual.applyShelfFilterPicksBatch>[0],
    ) => {
      applyPicksSpy(input)
      return actual.applyShelfFilterPicksBatch(input)
    },
  }
})

// The gate is module-level shared state, so a test that finishes with `hold`
// still true would hang the NEXT test's first `getShelf` — in this file or in
// any describe added below — with a timeout nobody would trace back to here.
afterEach(() => {
  shelfGate.hold = false
  shelfGate.release?.()
  shelfGate.release = null
  stockGate.hold = false
  stockGate.release?.()
  stockGate.release = null
  recipeGate.hold = false
  recipeGate.release?.()
  recipeGate.release = null
})

// The stored values are deliberately different from the submitted ones, and all
// four submitted values differ from each other. A view that forwards the item's
// stored target/refill, drops a field, or swaps the two therefore cannot pass.
const STORED = {
  packedQuantity: 1,
  unpackedQuantity: 0,
  targetQuantity: 6,
  refillThreshold: 2,
  // The "Active here" switch, stored on.
  isActive: true,
}
const SUBMITTED = {
  packedQuantity: 3,
  unpackedQuantity: 1,
  targetQuantity: 7,
  refillThreshold: 4,
  // The "Active here" switch travels in every save.
  isActive: true,
}

const stockMilk = () =>
  createItem(
    {
      name: 'Milk',
      tagIds: [],
      targetUnit: 'package',
      packageUnit: 'bottle',
      consumeAmount: 1,
      ...STORED,
    },
    DEFAULT_LOCATION_ID,
  )

// Opens the quick-update dialog on Milk, moves all four fields off their stored
// values via the steppers, then presses Update.
async function quickUpdateMilk(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole('button', { name: 'Update quantity of Milk' }),
  )
  const dialog = await screen.findByRole('dialog')
  const press = async (label: string, times: number) => {
    for (let i = 0; i < times; i++) {
      await user.click(within(dialog).getByRole('button', { name: label }))
    }
  }
  await press('Increase packed', 2) // 1 -> 3
  await press('Increase unpacked', 1) // 0 -> 1
  await press('Increase target quantity', 1) // 6 -> 7
  await press('Increase refill threshold', 2) // 2 -> 4
  await user.click(within(dialog).getByRole('button', { name: 'Update' }))
}

describe('ShelfDetailView quick update', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.recipes.clear()
    await db.vendors.clear()
    await db.locations.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))
    mutateAsync.mockReset()
    mutateAsync.mockResolvedValue(undefined)
  })

  it('user can edit target and refill from a shelf page and have all four stock fields saved', async () => {
    // Given a selection shelf holding an item with target 6 / refill 2
    const milk = await stockMilk()
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })
    const user = userEvent.setup()
    await renderWithRouter(<ShelfDetailView shelfId={shelf.id} />)

    // When the user raises every field in the quick-update dialog and submits
    await quickUpdateMilk(user)

    // Then all four fields reach the update mutation with the edited values
    expect(mutateAsync).toHaveBeenCalledTimes(1)
    expect(mutateAsync).toHaveBeenCalledWith({
      id: milk.id,
      updates: SUBMITTED,
    })
  })

  it('user can edit the due date from a shelf page when the item is in date mode', async () => {
    // Given a selection shelf holding an item in date mode with a stored due date
    const milk = await createItem(
      {
        name: 'Milk',
        tagIds: [],
        targetUnit: 'package',
        packageUnit: 'bottle',
        consumeAmount: 1,
        expirationMode: 'date',
        dueDate: new Date('2026-09-01'),
        ...STORED,
      },
      DEFAULT_LOCATION_ID,
    )
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })
    const user = userEvent.setup()
    await renderWithRouter(<ShelfDetailView shelfId={shelf.id} />)

    // When the user opens the dialog, edits the due date, and presses Update
    await user.click(
      await screen.findByRole('button', { name: 'Update quantity of Milk' }),
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/expires on/i), {
      target: { value: '2026-10-15' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))

    // Then the mutation receives the edited due date alongside the untouched
    // stored quantities — proving the view forwards `dueDate` through rather
    // than dropping it on the way to `updateItem.mutateAsync`.
    expect(mutateAsync).toHaveBeenCalledTimes(1)
    expect(mutateAsync).toHaveBeenCalledWith({
      id: milk.id,
      updates: { ...STORED, dueDate: new Date('2026-10-15') },
    })
  })
})

// Renders the view with a search already in the URL, so the tail is on without
// driving the toolbar's search toggle. `renderWithRouter` is pinned to '/'.
const renderSearching = async (shelfId: string, query: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const Wrapper = () => (
    <QueryClientProvider client={queryClient}>
      <ShelfDetailView shelfId={shelfId} />
      {/* For the failed-save messages (a toast) */}
      <Toaster />
    </QueryClientProvider>
  )
  const rootRoute = createRootRoute({ component: Wrapper })
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({
      initialEntries: [`/?q=${encodeURIComponent(query)}`],
    }),
  })
  render(<RouterProvider router={router} />)
  await router.load()
  return { queryClient }
}

describe('ShelfDetailView search tail', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.recipes.clear()
    await db.vendors.clear()
    await db.locations.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))
    shelfGate.hold = false
    shelfGate.release = null
  })

  it('user cannot press the group action again until its refetch lands', async () => {
    // Given an empty selection shelf and Milk stocked here — so Milk is a
    // bucket-2 row carrying a live "Add to shelf" button
    const milk = await stockMilk()
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    await renderSearching(shelf.id, 'Milk')

    const label = 'Add to shelf: Milk'
    expect(await screen.findByRole('button', { name: label })).toBeEnabled()

    // When the user presses it while the `['shelves', id]` refetch is held open
    shelfGate.hold = true
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: label }))
    })
    // The write has committed and `onSuccess` has fired — the refetch it kicked
    // off is now sitting on the gate.
    await waitFor(() => expect(shelfGate.release).not.toBeNull())
    // Everything already resolvable resolves. Without the returned
    // invalidation, THIS is where `mutateAsync` settles and the wiring hook's
    // `finally` re-enables the row against a `shelf.itemIds` that still has no
    // Milk in it — which is the regression this test exists to catch.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    // Then the button is still disabled — the mutation has not resolved,
    // because the list it feeds has not caught up yet
    expect(screen.getByRole('button', { name: label })).toBeDisabled()
    expect((await db.shelves.get(shelf.id))?.itemIds).toEqual([milk.id])

    // When the refetch lands
    await act(async () => {
      shelfGate.release?.()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    // Then Milk has moved out of the tail and into the shelf's own list
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: label })).toBeNull()
    })
    expect(
      screen.getByRole('button', { name: `Update quantity of ${milk.name}` }),
    ).toBeInTheDocument()
  })

  it('user can still press Create while an Add to shelf write is open', async () => {
    // Given an empty selection shelf, Milk stocked here, and the search
    // "Mil": Milk is a tail row, and no item is named "Mil", so Create shows
    await stockMilk()
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    await renderSearching(shelf.id, 'Mil')
    expect(
      await screen.findByRole('button', { name: 'Create item' }),
    ).toBeEnabled()

    // When the user presses Add to shelf and its refetch is held open
    shelfGate.hold = true
    await act(async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Add to shelf: Milk' }),
      )
    })
    await waitFor(() => expect(shelfGate.release).not.toBeNull())
    expect(
      screen.getByRole('button', { name: 'Add to shelf: Milk' }),
    ).toBeDisabled()

    // Then Create does not spin: that write is not a create
    expect(screen.getByRole('button', { name: 'Create item' })).toBeEnabled()
  })
})

// Field defaults `createItem` needs beyond `name`/`tagIds` — not stock-specific
// (see the identical comment on `itemDefaults` in `routes/index.test.tsx`,
// which this mirrors): `targetQuantity`/`refillThreshold`/`packedQuantity`/
// `unpackedQuantity` are per-location `ItemStock` state, `targetUnit` and
// `consumeAmount` are global `Item` configuration.
const itemDefaults = {
  targetUnit: 'package' as const,
  targetQuantity: 2,
  refillThreshold: 1,
  packedQuantity: 0,
  unpackedQuantity: 0,
  consumeAmount: 1,
}

describe('ShelfDetailView filter shelf picker', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.recipes.clear()
    await db.vendors.clear()
    await db.locations.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))
    shelfGate.hold = false
    shelfGate.release = null
    applyPicksSpy.mockClear()
  })

  it('user can join a single-criterion filter shelf by confirming its pre-selected pick', async () => {
    // Given a filter shelf keyed on one tag, and a stocked item lacking that
    // tag (so it is in bucket 2 — stocked here, absent from this shelf's list)
    const categoryType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const snackTag = await createTag({
      typeId: categoryType.id,
      name: 'Snacks',
    })
    const shelf = await createShelf({
      name: 'Snack Shelf',
      type: 'filter',
      order: 0,
      filterConfig: { tagIds: [snackTag.id] },
    })
    const pretzels = await createItem({
      name: 'Pretzels',
      tagIds: [],
      ...itemDefaults,
    })
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'pretzels')

    // When the user searches for it and presses Add to shelf
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Pretzels' }),
    )

    // Then the dialog opens — always, per the designer's double-confirm
    // ruling (2026-08-28) — and the axis's single option is ALREADY
    // selected, so Confirm needs no interaction from the user
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: 'Snacks' })).toBeChecked()
    const addButton = within(dialog).getByRole('button', { name: 'Add' })
    expect(addButton).toBeEnabled()

    // When the user confirms
    await user.click(addButton)

    // Then the item gains the tag
    await waitFor(() =>
      expect(applyPicksSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: pretzels.id,
          addTagIds: [snackTag.id],
        }),
      ),
    )
  })

  it('pre-selects a single-option VENDOR axis, mapping the confirmed pick onto addVendorIds', async () => {
    // Given a filter shelf keyed on a single vendor — the vendor half of the
    // pre-selection path, which the tag-only test above does not exercise. A
    // swapped mapping (e.g. `addVendorIds: picks.tagIds`) would still pass
    // every tag-only assertion in this file.
    const costco = await createVendor('Costco')
    const shelf = await createShelf({
      name: 'Costco Shelf',
      type: 'filter',
      order: 0,
      filterConfig: { vendorIds: [costco.id] },
    })
    const cereal = await createItem({
      name: 'Cereal',
      tagIds: [],
      ...itemDefaults,
    })
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'cereal')

    // When the user presses Add to shelf
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Cereal' }),
    )

    // Then the dialog opens with its single vendor option already selected
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: 'Costco' })).toBeChecked()

    // When the user confirms
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))

    // Then the vendor pick lands on addVendorIds, not addTagIds
    await waitFor(() =>
      expect(applyPicksSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: cereal.id,
          addTagIds: [],
          addVendorIds: [costco.id],
        }),
      ),
    )
  })

  it('user picks one option per axis when the shelf filters on two tag types', async () => {
    // Given a filter shelf with Category(Dairy|Frozen) AND Storage(Fridge|Pantry)
    const categoryType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const storageType = await createTagType({
      name: 'Storage',
      color: TagColor.green,
    })
    const dairyTag = await createTag({ typeId: categoryType.id, name: 'Dairy' })
    const frozenTag = await createTag({
      typeId: categoryType.id,
      name: 'Frozen',
    })
    const fridgeTag = await createTag({
      typeId: storageType.id,
      name: 'Fridge',
    })
    const pantryTag = await createTag({
      typeId: storageType.id,
      name: 'Pantry',
    })
    const shelf = await createShelf({
      name: 'Mixed Shelf',
      type: 'filter',
      order: 0,
      filterConfig: {
        tagIds: [dairyTag.id, frozenTag.id, fridgeTag.id, pantryTag.id],
      },
    })
    const yogurt = await createItem({
      name: 'Yogurt',
      tagIds: [],
      ...itemDefaults,
    })
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'yogurt')

    // When the user presses Add to shelf on a bucket-2 row
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Yogurt' }),
    )

    // Then the dialog opens with BOTH axes
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Category')).toBeInTheDocument()
    expect(within(dialog).getByText('Storage')).toBeInTheDocument()

    // And confirming applies both picks
    await user.click(within(dialog).getByRole('radio', { name: 'Dairy' }))
    await user.click(within(dialog).getByRole('radio', { name: 'Fridge' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() =>
      expect(applyPicksSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: yogurt.id,
          addTagIds: expect.arrayContaining([dairyTag.id, fridgeTag.id]),
        }),
      ),
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('shows an axis as met once the underlying item gains it while the dialog stays open', async () => {
    // Given the same two-axis filter shelf, opened on an item that satisfies
    // neither axis
    const categoryType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const storageType = await createTagType({
      name: 'Storage',
      color: TagColor.green,
    })
    const dairyTag = await createTag({ typeId: categoryType.id, name: 'Dairy' })
    const frozenTag = await createTag({
      typeId: categoryType.id,
      name: 'Frozen',
    })
    const fridgeTag = await createTag({
      typeId: storageType.id,
      name: 'Fridge',
    })
    const pantryTag = await createTag({
      typeId: storageType.id,
      name: 'Pantry',
    })
    const shelf = await createShelf({
      name: 'Mixed Shelf',
      type: 'filter',
      order: 0,
      filterConfig: {
        tagIds: [dairyTag.id, frozenTag.id, fridgeTag.id, pantryTag.id],
      },
    })
    const yogurt = await createItem({
      name: 'Yogurt',
      tagIds: [],
      ...itemDefaults,
    })
    const user = userEvent.setup()
    const { queryClient } = await renderSearching(shelf.id, 'yogurt')

    // When the dialog is opened with both axes unmet
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Yogurt' }),
    )
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByRole('radio', { name: 'Dairy' }),
    ).toBeInTheDocument()

    // And the item gains the Dairy tag from OUTSIDE the dialog — standing in
    // for a concurrent edit from another tab or surface whose own refetch
    // lands while this dialog is still open
    await db.items.update(yogurt.id, { tagIds: [dairyTag.id] })
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['items'] })
    })

    // Then the Category axis renders read-only as already-satisfied — the
    // dialog's item is re-derived live from `allItems`, not frozen at the
    // moment the button was pressed — while the dialog stays open and the
    // untouched Storage axis is still an open choice
    await waitFor(() =>
      expect(
        within(dialog).getByText(/already set: dairy/i),
      ).toBeInTheDocument(),
    )
    expect(
      within(dialog).queryByRole('radio', { name: 'Dairy' }),
    ).not.toBeInTheDocument()
    expect(
      within(dialog).getByRole('radio', { name: 'Fridge' }),
    ).toBeInTheDocument()
  })

  it('does not ask about an axis the item already satisfies', async () => {
    // Given the item is already tagged Frozen and the shelf also filters on
    // a vendor axis with two options — a genuine choice, so an open radio
    // group is expected there regardless of the dialog's own always-open
    // behaviour
    const categoryType = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const frozenTag = await createTag({
      typeId: categoryType.id,
      name: 'Frozen',
    })
    const costco = await createVendor('Costco')
    const walmart = await createVendor('Walmart')
    const shelf = await createShelf({
      name: 'Frozen Shelf',
      type: 'filter',
      order: 0,
      filterConfig: {
        tagIds: [frozenTag.id],
        vendorIds: [costco.id, walmart.id],
      },
    })
    await createItem({
      name: 'Peas',
      tagIds: [frozenTag.id],
      ...itemDefaults,
    })
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'peas')

    // When the row's button is pressed
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Peas' }),
    )

    // Then only the vendor axis is open — Category shows as already set,
    // with no radio option offered for its already-satisfied tag
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/already set: frozen/i)).toBeInTheDocument()
    expect(
      within(dialog).queryByRole('radio', { name: 'Frozen' }),
    ).not.toBeInTheDocument()
    expect(
      within(dialog).getByRole('radio', { name: 'Costco' }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('radio', { name: 'Walmart' }),
    ).toBeInTheDocument()
  })

  it('user sees a note instead of Add to shelf when joining would add a non-consumable item to a recipe', async () => {
    // Given a filter shelf keyed on a recipe, a non-consumable Cup and a
    // consumable Cocoa, both stocked here and in no recipe (owner decision
    // 2026-11-26: only consumable items can be in a recipe)
    const recipe = await createRecipe({ name: 'Hot Chocolate', items: [] })
    const shelf = await createShelf({
      name: 'Hot Drinks',
      type: 'filter',
      order: 0,
      filterConfig: { recipeIds: [recipe.id] },
    })
    await createItem({
      name: 'Cup',
      tagIds: [],
      consumable: false,
      ...itemDefaults,
    })
    await createItem({ name: 'Cocoa', tagIds: [], ...itemDefaults })

    // When the user searches for "c"
    await renderSearching(shelf.id, 'c')

    // Then Cocoa can join, and Cup shows the reason instead of a button
    expect(
      await screen.findByRole('button', { name: 'Add to shelf: Cocoa' }),
    ).toBeEnabled()
    expect(
      screen.queryByRole('button', { name: 'Add to shelf: Cup' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Not consumable, so it cannot be added to a recipe.'),
    ).toBeInTheDocument()
  })

  it('keeps the inert note when the shelf filters on a deleted vendor only', async () => {
    // Given a filter shelf whose vendorIds name a vendor that no longer exists
    const shelf = await createShelf({
      name: 'Ghost Shelf',
      type: 'filter',
      order: 0,
      filterConfig: { vendorIds: ['deleted-vendor-id'] },
    })
    await createItem({ name: 'Chips', tagIds: [], ...itemDefaults })
    await renderSearching(shelf.id, 'chips')

    // Then bucket 2 renders the note, not a button — no press could satisfy
    // that axis
    expect(
      await screen.findByText(/doesn't match this shelf's filters/i),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /add to shelf/i }),
    ).not.toBeInTheDocument()
  })

  // Catalog names, plan task D.4 (from the D.3 review). The view passes
  // `useDisplayName()`'s function to `deriveFilterAxes`. With `r.name` there
  // (the mirror, EN here), every other test stays green.
  it('user in a TW app sees the TW tag type and tag names in the picks dialog', async () => {
    // Given a TW app, a filter shelf keyed on one tag, and an item without it.
    // Every row has both names, so its mirror `name` is EN.
    await i18n.changeLanguage('tw')
    try {
      const categoryType = await createTagType({
        name: 'Category',
        names: { en: 'Category', tw: '類別' },
        color: TagColor.blue,
      })
      const snackTag = await createTag({
        typeId: categoryType.id,
        name: 'Snacks',
        names: { en: 'Snacks', tw: '零食' },
      })
      const shelf = await createShelf({
        name: 'Snack Shelf',
        type: 'filter',
        order: 0,
        filterConfig: { tagIds: [snackTag.id] },
      })
      await createItem({
        name: 'Pretzels',
        names: { en: 'Pretzels', tw: '蝴蝶餅' },
        tagIds: [],
        ...itemDefaults,
      })
      const user = userEvent.setup()
      await renderSearching(shelf.id, 'pretzels')

      // When the user presses Add to shelf on the item
      await user.click(await screen.findByRole('button', { name: /蝴蝶餅/ }))

      // Then the dialog names the tag type and the tag in TW
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByRole('radio', { name: '零食' })).toBeChecked()
      expect(dialog).toHaveTextContent('類別')
      expect(dialog).not.toHaveTextContent('Snacks')
      expect(dialog).not.toHaveTextContent('Category')
    } finally {
      await i18n.changeLanguage('en')
    }
  })
})

// A failed create from search
// (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md). Before the
// fix the create's catch showed nothing, and the shelf write after it was a
// `mutate` whose error nobody read.
describe('ShelfDetailView create from search', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.locations.clear()
    sessionStorage.clear()
    localStorage.clear()
    shelfGate.hold = false
    shelfGate.release = null
  })

  it('user sees a message when creating an item from search fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a selection shelf, and a database that refuses the new item
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      await renderSearching(shelf.id, 'Butter')
      vi.spyOn(db.items, 'add').mockRejectedValueOnce(new Error('disk full'))
      const user = userEvent.setup()

      // When the user presses Create, then Create in Add Item
      await user.click(
        await screen.findByRole('button', { name: 'Create item' }),
      )
      const dialog = await createInAddItemDialog(user, 'Butter')

      // Then Add Item stays open and says the item was not created
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Could not create Butter. Please try again.',
      )
      // And Create can be pressed again
      expect(
        within(dialog).getByRole('button', { name: 'Create "Butter"' }),
      ).toBeEnabled()
      expect(await db.items.count()).toBe(0)
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })

  it('user sees a message when adding the new item to the shelf fails', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a selection shelf, and a database that refuses the shelf write
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      await renderSearching(shelf.id, 'Butter')
      vi.spyOn(db.shelves, 'update').mockRejectedValueOnce(
        new Error('disk full'),
      )
      const user = userEvent.setup()

      // When the user presses Create, then Create in Add Item
      await user.click(
        await screen.findByRole('button', { name: 'Create item' }),
      )
      await createInAddItemDialog(user, 'Butter')

      // Then a message says the change was not saved
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      // And the shelf is unchanged
      expect((await db.shelves.get(shelf.id))?.itemIds).toEqual([])
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
      vi.restoreAllMocks()
    }
  })
})

// Shelf consumable plan task B.6 (design section 6, decisions C11, C12, C14,
// C16, C28): a filter shelf with a Consumable rule.
describe('ShelfDetailView consumable rule', () => {
  const OFFICE = 'loc-office'

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.recipes.clear()
    await db.vendors.clear()
    await db.locations.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))
    shelfGate.hold = false
    shelfGate.release = null
    applyPicksSpy.mockClear()
    // Two locations. Home is the active one.
    const now = new Date()
    await db.locations.bulkPut([
      {
        id: DEFAULT_LOCATION_ID,
        name: 'Home',
        order: 0,
        createdAt: now,
        updatedAt: now,
      },
      { id: OFFICE, name: 'Office', order: 1, createdAt: now, updatedAt: now },
    ])
  })

  // Mug: consumable, in the Breakfast recipe, stocked at both locations with
  // numbers that all differ. So "convert each row" and "convert the active
  // row only" give different writes.
  const seedMug = async () => {
    const mug = await createItem(
      {
        name: 'Mug',
        tagIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        packedQuantity: 2,
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 0.5,
      },
      DEFAULT_LOCATION_ID,
    )
    await upsertItemStock(mug.id, OFFICE, {
      packedQuantity: 1,
      unpackedQuantity: 0.25,
      targetQuantity: 1.5,
      refillThreshold: 0,
    })
    await createRecipe({
      name: 'Breakfast',
      items: [{ itemId: mug.id, defaultAmount: 1 }],
    })
    return mug
  }

  const notConsumableShelf = () =>
    createShelf({
      name: 'Kitchenware',
      type: 'filter',
      order: 0,
      filterConfig: { consumable: 'notConsumable' },
    })

  it('user who adds an item to a Not consumable shelf sends each location with its own numbers', async () => {
    // Given a Not consumable shelf and Mug stocked at Home and Office
    const mug = await seedMug()
    const shelf = await notConsumableShelf()
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'mug')

    // When the user presses Add to shelf, then Add
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Mug' }),
    )
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByRole('radio', { name: 'Mark as not consumable' }),
    ).toBeChecked()
    // The table waits for the stock rows
    await within(dialog).findByRole('spinbutton', {
      name: 'New target quantity at Office',
    })
    expect(dialog).toHaveTextContent('It will be removed from 1 recipe')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))

    // Then ONE write carries the flag and both locations' own numbers
    await waitFor(() => expect(applyPicksSpy).toHaveBeenCalledTimes(1))
    expect(applyPicksSpy.mock.calls[0]?.[0]).toMatchObject({
      itemId: mug.id,
      consumable: false,
      stockConversions: [
        {
          locationId: DEFAULT_LOCATION_ID,
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 3,
            refillThreshold: 1,
          },
        },
        {
          locationId: OFFICE,
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 2,
            refillThreshold: 0,
          },
        },
      ],
    })
    // And the write landed: Mug is not consumable, Office converted
    await waitFor(async () =>
      expect((await db.items.get(mug.id))?.consumable).toBe(false),
    )
    const office = await db.itemStocks
      .where('itemId')
      .equals(mug.id)
      .filter((row) => row.locationId === OFFICE)
      .first()
    expect(office).toMatchObject({
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 0,
    })
  })

  it('user can change a Target in the dialog, and the edited number is sent', async () => {
    await seedMug()
    const shelf = await notConsumableShelf()
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'mug')

    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Mug' }),
    )
    const dialog = await screen.findByRole('dialog')
    const field = await within(dialog).findByRole('spinbutton', {
      name: 'New target quantity at Office',
    })
    await user.clear(field)
    await user.type(field, '4')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(applyPicksSpy).toHaveBeenCalledTimes(1))
    const sent = applyPicksSpy.mock.calls[0]?.[0].stockConversions
    expect(sent?.[1]).toEqual({
      locationId: OFFICE,
      quantities: {
        unpackedQuantity: 0,
        targetQuantity: 4,
        refillThreshold: 0,
      },
    })
  })

  it('user cannot add while the stock rows are still loading', async () => {
    await seedMug()
    const shelf = await notConsumableShelf()
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'mug')

    // Given the item's stock rows have not been read yet
    stockGate.hold = true
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Mug' }),
    )
    const dialog = await screen.findByRole('dialog')

    // Then Add is off and the row says why
    expect(dialog).toHaveTextContent('Loading data…')
    const add = within(dialog).getByRole('button', { name: 'Add' })
    expect(add).toBeDisabled()
    await user.click(add)
    expect(applyPicksSpy).not.toHaveBeenCalled()

    // When the rows arrive, the table shows and Add turns on
    await act(async () => {
      stockGate.release?.()
    })
    await within(dialog).findByRole('spinbutton', {
      name: 'New target quantity at Office',
    })
    expect(add).toBeEnabled()
  })

  it('user cannot add while the recipes are still loading', async () => {
    await seedMug()
    const shelf = await notConsumableShelf()
    const user = userEvent.setup()

    // Given the recipes have not been read yet (the stock rows have)
    recipeGate.hold = true
    await renderSearching(shelf.id, 'mug')
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Mug' }),
    )
    const dialog = await screen.findByRole('dialog')

    // Then Add is off and the row says why. A plan made now would count no
    // recipe, and Mug would stay in Breakfast as a non-consumable item.
    expect(dialog).toHaveTextContent('Loading data…')
    const add = within(dialog).getByRole('button', { name: 'Add' })
    expect(add).toBeDisabled()

    // When the recipes arrive, the recipe line shows and Add turns on
    await act(async () => {
      recipeGate.release?.()
    })
    await waitFor(() =>
      expect(dialog).toHaveTextContent('It will be removed from 1 recipe'),
    )
    expect(add).toBeEnabled()
  })

  it('user sees the recipe note on a recipe-only shelf, and Add to shelf on a Consumable + recipe shelf', async () => {
    // Given a non-consumable Cup, and a recipe
    const recipe = await createRecipe({ name: 'Hot Chocolate', items: [] })
    const cup = await createItem({
      name: 'Cup',
      tagIds: [],
      consumable: false,
      ...itemDefaults,
    })
    const recipeOnly = await createShelf({
      name: 'Hot Drinks',
      type: 'filter',
      order: 0,
      filterConfig: { recipeIds: [recipe.id] },
    })
    const consumableAndRecipe = await createShelf({
      name: 'Breakfast Things',
      type: 'filter',
      order: 1,
      filterConfig: { consumable: 'consumable', recipeIds: [recipe.id] },
    })

    // Then the recipe-only shelf keeps the #437 note
    await renderSearching(recipeOnly.id, 'cup')
    expect(
      await screen.findByText(
        'Not consumable, so it cannot be added to a recipe.',
      ),
    ).toBeInTheDocument()
    cleanup()

    // And the Consumable + recipe shelf offers the button (the dialog marks
    // Cup consumable first, so the recipe link is allowed: C16)
    const user = userEvent.setup()
    await renderSearching(consumableAndRecipe.id, 'cup')
    await user.click(
      await screen.findByRole('button', { name: 'Add to shelf: Cup' }),
    )
    expect(
      screen.queryByText('Not consumable, so it cannot be added to a recipe.'),
    ).not.toBeInTheDocument()
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(applyPicksSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: cup.id,
          consumable: true,
          addRecipeId: recipe.id,
        }),
      ),
    )
    await waitFor(async () =>
      expect((await db.items.get(cup.id))?.consumable).toBe(true),
    )
  })

  it('user sees the Info tab note for a measurement item on a Not consumable shelf', async () => {
    await createItem({
      name: 'Flour',
      tagIds: [],
      ...itemDefaults,
      targetUnit: 'measurement',
      measurementUnit: 'g',
      amountPerPackage: 1000,
    })
    const shelf = await notConsumableShelf()
    await renderSearching(shelf.id, 'flour')

    expect(
      await screen.findByText(
        "This item is tracked in a measurement unit. To make it not consumable, use the item's Info tab.",
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Add to shelf: Flour' }),
    ).not.toBeInTheDocument()
  })

  it('user who creates an item on a Not consumable shelf gets a not consumable item that shows on the shelf', async () => {
    const shelf = await notConsumableShelf()
    const user = userEvent.setup()
    await renderSearching(shelf.id, 'Plates')

    await user.click(await screen.findByRole('button', { name: 'Create item' }))
    // Add Item opens with Consumable fixed off (search Create design, D6)
    const consumable = await screen.findByRole('switch', { name: 'Consumable' })
    expect(consumable).not.toBeChecked()
    expect(consumable).toBeDisabled()
    await createInAddItemDialog(user, 'Plates')

    await waitFor(async () => {
      const plates = await db.items.filter((i) => i.name === 'Plates').first()
      expect(plates?.consumable).toBe(false)
    })
    expect(
      await screen.findByRole('button', { name: 'Update quantity of Plates' }),
    ).toBeInTheDocument()
  })

  it('user sees "Doesn\'t match" on a Not consumable shelf with a recipe rule', async () => {
    const recipe = await createRecipe({ name: 'Breakfast', items: [] })
    const shelf = await createShelf({
      name: 'Odd Shelf',
      type: 'filter',
      order: 0,
      filterConfig: { consumable: 'notConsumable', recipeIds: [recipe.id] },
    })
    await createItem({ name: 'Cocoa', tagIds: [], ...itemDefaults })
    await renderSearching(shelf.id, 'cocoa')

    expect(
      await screen.findByText(/doesn't match this shelf's filters/i),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /add to shelf/i }),
    ).not.toBeInTheDocument()
  })
})
