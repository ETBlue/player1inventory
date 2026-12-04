import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createVendor,
  getItemStock,
  upsertItemStock,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { asLocationRole, resetRole } from '@/test/rolePermissions'
import { DEFAULT_LOCATION_ID } from '@/types'

// Select mode on the pantry lists (bulk edit items, design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, B3 to B7 and
// B19; plan task B.7). The pages render through the real route, with local
// data (Dexie). Roles come from `test/rolePermissions.ts`.
vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { useRoleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      // The real hook always runs, so the hook order never changes. A hook
      // (not `roleOverride()`): one test changes the role while the page is
      // open, and the page must render again.
      const live = real.usePermissions()
      const role = useRoleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
    db.inventoryLogs.clear(),
  ])
  await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
  sessionStorage.clear()
  localStorage.setItem('e2e-skip-onboarding', 'true')
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  resetRole()
  localStorage.removeItem('e2e-skip-onboarding')
})

function renderAt(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

/** An item stocked at the active local location (or at `locationId`). */
function makeItem(
  name: string,
  extra: Record<string, unknown> = {},
  locationId: string = DEFAULT_LOCATION_ID,
) {
  return createItem(
    {
      name,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [],
      ...extra,
    },
    locationId,
  )
}

const selectButton = () => screen.queryByRole('button', { name: 'Select' })
const selectBar = () => screen.queryByRole('region', { name: 'Selected items' })

async function search(user: ReturnType<typeof userEvent.setup>, query: string) {
  const box = screen.queryByPlaceholderText(/search items/i)
  if (!box) {
    await user.click(screen.getByRole('button', { name: /toggle search/i }))
  }
  const input = await screen.findByPlaceholderText(/search items/i)
  await user.clear(input)
  if (query) await user.type(input, query)
}

/** The ids of the items stocked at the active local location. */
async function stockedHereIds() {
  const rows = await db.itemStocks
    .where('locationId')
    .equals(DEFAULT_LOCATION_ID)
    .toArray()
  return rows.map((row) => row.itemId)
}

// The four pantry lists that get Select mode (design B1). Each `path()`
// makes its group hold every item stocked here, so the four views show the
// same rows; an item stocked only elsewhere stays out of the group.
const views = [
  { name: 'Pantry list', path: async () => '/' },
  {
    name: 'shelf view',
    path: async () => {
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: await stockedHereIds(),
      })
      return `/?groupBy=shelf&id=${shelf.id}`
    },
  },
  {
    name: 'vendor view',
    path: async () => {
      const vendor = await createVendor('Corner shop')
      for (const id of await stockedHereIds()) {
        await db.items.update(id, { vendorIds: [vendor.id] })
      }
      return `/?groupBy=vendor&id=${vendor.id}`
    },
  },
  {
    name: 'recipe view',
    path: async () => {
      const recipe = await createRecipe({
        name: 'Breakfast',
        items: (await stockedHereIds()).map((itemId) => ({
          itemId,
          defaultAmount: 1,
        })),
      })
      return `/?groupBy=recipe&id=${recipe.id}`
    },
  },
] as const

describe.each(views)('$name Select mode', (view) => {
  it('location viewer sees no Select button', async () => {
    // Given a person who is only a viewer of the active location
    await makeItem('Milk')
    asLocationRole('viewer')
    renderAt(await view.path())

    // When the list has rendered
    expect(await screen.findByText('Milk')).toBeInTheDocument()

    // Then there is no Select button (B3)
    expect(selectButton()).toBeNull()
  })

  it('household member who is a participant here sees Select', async () => {
    // Given a household member with the participant role here (owner answer O4)
    await makeItem('Milk')
    asLocationRole('participant', 'member')
    renderAt(await view.path())

    // Then Select shows
    expect(await screen.findByRole('button', { name: 'Select' })).toBeVisible()
  })

  it('user can pick items by tapping the cards, and Cancel ends Select mode', async () => {
    await makeItem('Milk')
    await makeItem('Bread')
    const user = userEvent.setup()
    renderAt(await view.path())

    // When Select is pressed and the Milk card is tapped
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(screen.getByText('Milk'))

    // Then Milk is picked and the bar counts 1
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Select Bread' }),
    ).not.toBeChecked()
    expect(
      within(selectBar() as HTMLElement).getByText('1 selected'),
    ).toBeInTheDocument()

    // When Cancel is pressed, Select mode ends
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(selectBar()).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Select Milk' })).toBeNull()
  })

  it('user sees no checkbox on a search row that is not stocked here', async () => {
    // Given Milk stocked here and Mints stocked only in the Garage
    const garage = await createLocation('Garage')
    await makeItem('Milk')
    await makeItem('Mints', {}, garage.id)
    const user = userEvent.setup()
    renderAt(await view.path())

    // When Select mode is on and the search matches both
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await search(user, 'mi')

    // Then the tail row Mints shows (present first), with no checkbox (B4)
    expect(await screen.findByText('Mints')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeVisible()
    expect(screen.queryByRole('checkbox', { name: 'Select Mints' })).toBeNull()
  })

  it('user picks only the shown rows with Select all shown, and keeps hidden picks', async () => {
    await makeItem('Milk')
    await makeItem('Bread')
    await makeItem('Butter')
    const user = userEvent.setup()
    renderAt(await view.path())

    // Given Bread picked
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Bread' }))

    // When a search shows only Milk, and Select all shown is pressed
    await search(user, 'milk')
    await waitFor(() => expect(screen.queryByText('Butter')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Select all shown' }))

    // Then Milk and the hidden Bread are picked, Butter is not (O3)
    expect(
      within(selectBar() as HTMLElement).getByText('2 selected'),
    ).toBeInTheDocument()
    await search(user, '')
    expect(
      await screen.findByRole('checkbox', { name: 'Select Butter' }),
    ).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Bread' })).toBeChecked()

    // And Edit, with Bread hidden by a search again, edits both picks (O3)
    await search(user, 'milk')
    await waitFor(() => expect(screen.queryByText('Bread')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(
      await screen.findByRole('dialog', { name: 'Edit 2 items' }),
    ).toBeInTheDocument()
  })

  // Main session review M1 of tasks B.7 and B.8: picks made at one location
  // must never become edits at another one.
  it('user leaves Select mode when the active location changes', async () => {
    // Given Milk stocked here AND in the Garage, with different numbers
    const garage = await createLocation('Garage')
    const milk = await makeItem('Milk')
    await upsertItemStock(milk.id, garage.id, {
      packedQuantity: 5,
      unpackedQuantity: 0,
      targetQuantity: 6,
      refillThreshold: 3,
    })
    const user = userEvent.setup()
    renderAt(await view.path())

    // And Milk picked
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Milk' }))
    expect(
      within(selectBar() as HTMLElement).getByText('1 selected'),
    ).toBeInTheDocument()

    // When the location switcher moves the page to the Garage
    const [switcher] = screen.getAllByRole('button', {
      name: /switch location/i,
    })
    await user.click(switcher as HTMLElement)
    await user.click(await screen.findByRole('menuitem', { name: 'Garage' }))

    // Then Milk still shows (the Garage stocks it), and Select mode is over:
    // no bar, no checkbox
    await waitFor(() => expect(selectBar()).toBeNull())
    expect(screen.getByText('Milk')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Select Milk' })).toBeNull()

    // And Select starts again with nothing picked
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(
      within(selectBar() as HTMLElement).getByText('0 selected'),
    ).toBeInTheDocument()

    // And nothing was written at either location
    expect((await getItemStock(milk.id, garage.id))?.refillThreshold).toBe(3)
    expect(
      (await getItemStock(milk.id, DEFAULT_LOCATION_ID))?.refillThreshold,
    ).toBe(1)
  })

  it('user leaves Select mode when they lose the right to change stock here', async () => {
    // Given a participant here, in Select mode with Milk picked
    await makeItem('Milk')
    asLocationRole('participant')
    const user = userEvent.setup()
    renderAt(await view.path())
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Milk' }))
    expect(selectBar()).not.toBeNull()

    // When their role here becomes viewer (a live role change)
    act(() => asLocationRole('viewer'))

    // Then the bar, the checkboxes and the Select button are gone
    await waitFor(() => expect(selectBar()).toBeNull())
    expect(screen.getByText('Milk')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Select Milk' })).toBeNull()
    expect(selectButton()).toBeNull()
  })

  // Final review of PR B: the open dialog AND its confirm must close too,
  // not only the bar. The confirm keeps what Update took, so without the
  // close it would still offer Apply.
  async function openConfirmForMilk(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Milk' }))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit 1 item' })
    const refill = within(dialog).getByRole('spinbutton', {
      name: /refill threshold/i,
    })
    await user.clear(refill)
    await user.type(refill, '4')
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Update' }),
      ).toBeEnabled(),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
  }

  it('user sees the open confirm close when the active location changes', async () => {
    // Given Milk stocked here and in the Garage, and the confirm open
    const garage = await createLocation('Garage')
    const milk = await makeItem('Milk')
    await upsertItemStock(milk.id, garage.id, {
      packedQuantity: 5,
      unpackedQuantity: 0,
      targetQuantity: 6,
      refillThreshold: 3,
    })
    const user = userEvent.setup()
    renderAt(await view.path())
    await openConfirmForMilk(user)

    // When the location switcher behind the dialogs moves the tab to the
    // Garage (another way the location changes while a dialog is open: the
    // tab moving after a lost role). The open dialog blocks pointer events
    // for `userEvent`, so `fireEvent` drives the switcher.
    const [switcher] = screen.getAllByRole('button', {
      name: /switch location/i,
      hidden: true,
    })
    fireEvent.pointerDown(switcher as HTMLElement, {
      button: 0,
      ctrlKey: false,
      pointerType: 'mouse',
    })
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Garage', hidden: true }),
    )

    // Then both dialogs and the bar are gone, also once the Garage list
    // has loaded
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(selectBar()).toBeNull()
    expect(await screen.findByText('Milk')).toBeInTheDocument()
    expect(selectBar()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()

    // And nothing was written
    expect((await getItemStock(milk.id, garage.id))?.refillThreshold).toBe(3)
    expect(
      (await getItemStock(milk.id, DEFAULT_LOCATION_ID))?.refillThreshold,
    ).toBe(1)
  })

  it('user sees the open confirm close when they lose the right to change stock here', async () => {
    // Given a participant here, with the confirm open
    const milk = await makeItem('Milk')
    asLocationRole('participant')
    const user = userEvent.setup()
    renderAt(await view.path())
    await openConfirmForMilk(user)

    // When their role here becomes viewer
    act(() => asLocationRole('viewer'))

    // Then both dialogs and the bar are gone, and nothing was written
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(selectBar()).toBeNull()
    expect(
      (await getItemStock(milk.id, DEFAULT_LOCATION_ID))?.refillThreshold,
    ).toBe(1)
  })

  it('user can pick an "Inactive here" row, and Select all shown picks it', async () => {
    // Given Milk active here and Salt inactive here
    await makeItem('Milk')
    const salt = await makeItem('Salt')
    await upsertItemStock(salt.id, DEFAULT_LOCATION_ID, { isActive: false })
    const user = userEvent.setup()
    renderAt(await view.path())

    // When Select all shown is pressed
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(screen.getByRole('button', { name: 'Select all shown' }))

    // Then both are picked, the inactive row too (design B4)
    expect(screen.getByRole('checkbox', { name: 'Select Salt' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeChecked()
    expect(
      within(selectBar() as HTMLElement).getByText('2 selected'),
    ).toBeInTheDocument()
  })

  it('user leaves Select mode after Update, and the picked items change', async () => {
    const milk = await makeItem('Milk')
    const bread = await makeItem('Bread')
    const user = userEvent.setup()
    renderAt(await view.path())

    // Given Milk picked
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Milk' }))

    // When Edit opens the dialog, Refill is set to 4, and Update, Apply
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit 1 item' })
    const refill = within(dialog).getByRole('spinbutton', {
      name: /refill threshold/i,
    })
    await user.clear(refill)
    await user.type(refill, '4')
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Update' }),
      ).toBeEnabled(),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    const confirm = await screen.findByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: 'Apply' }))

    // Then the dialog closes and Select mode ends (B19)
    // (the open confirm hides the dialog from role queries, so wait for the
    // bar to go, then check both dialogs are gone)
    await waitFor(() => expect(selectBar()).toBeNull())
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Select Milk' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Select' })).toBeVisible()

    // And only Milk got the new Refill
    expect(
      (await getItemStock(milk.id, DEFAULT_LOCATION_ID))?.refillThreshold,
    ).toBe(4)
    expect(
      (await getItemStock(bread.id, DEFAULT_LOCATION_ID))?.refillThreshold,
    ).toBe(1)
  })
})

// The detail views show only the group's items. An item stocked here but
// not in the group must stay out of Select all shown and out of the picks.
const groupViews = [
  {
    name: 'shelf view',
    path: async (itemIds: string[]) => {
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds,
      })
      return `/?groupBy=shelf&id=${shelf.id}`
    },
  },
  {
    name: 'vendor view',
    path: async (itemIds: string[]) => {
      const vendor = await createVendor('Corner shop')
      for (const id of itemIds) {
        await db.items.update(id, { vendorIds: [vendor.id] })
      }
      return `/?groupBy=vendor&id=${vendor.id}`
    },
  },
  {
    name: 'recipe view',
    path: async (itemIds: string[]) => {
      const recipe = await createRecipe({
        name: 'Breakfast',
        items: itemIds.map((itemId) => ({ itemId, defaultAmount: 1 })),
      })
      return `/?groupBy=recipe&id=${recipe.id}`
    },
  },
] as const

describe.each(groupViews)('$name Select all shown', (view) => {
  it('user picks only the group items, not an item stocked here outside the group', async () => {
    // Given Milk in the group, and Bread stocked here but not in the group
    const milk = await makeItem('Milk')
    await makeItem('Bread')
    const user = userEvent.setup()
    renderAt(await view.path([milk.id]))

    // When Select all shown is pressed
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Select all shown' }))

    // Then only Milk is picked, and Edit edits one item
    expect(
      within(selectBar() as HTMLElement).getByText('1 selected'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(
      await screen.findByRole('dialog', { name: 'Edit 1 item' }),
    ).toBeInTheDocument()
  })
})

describe('Pantry list card taps in Select mode', () => {
  it('user picks an item by tapping the lower part of its card', async () => {
    // Given Milk with one vendor, so its card shows "1 vendor" below the name
    const vendor = await createVendor('Corner shop')
    await makeItem('Milk', { vendorIds: [vendor.id] })
    const user = userEvent.setup()
    renderAt('/')

    // When Select mode is on and "1 vendor" is tapped
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    await user.click(await screen.findByText('1 vendor'))

    // Then Milk is picked
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeChecked()
  })
})

// Final review of PR B, item 3: on a phone the toolbar has two rows
// (`stackOnPhone`), so the DOM order (the Tab order) must follow the rows:
// row 1 (switcher, view toggle, Select, Add) before row 2 (sort ... search).
// From `sm` up it is one row, and Select and Add come last.
describe('Pantry list toolbar Tab order', () => {
  afterEach(() => vi.restoreAllMocks())

  function wide(matches: boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: matches && query === '(min-width: 40rem)',
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    )
  }

  const follows = (a: HTMLElement, b: HTMLElement) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it('user tabs to Select and Add before the sort buttons on a phone', async () => {
    wide(false)
    await makeItem('Milk')
    renderAt('/')
    const select = await screen.findByRole('button', { name: 'Select' })
    const add = screen.getByRole('button', { name: 'Add item' })
    const sort = screen.getByRole('button', { name: 'Sort by criteria' })
    expect(follows(select, sort)).toBe(true)
    expect(follows(add, sort)).toBe(true)
  })

  it('user tabs to the sort buttons before Select and Add on a wider screen', async () => {
    wide(true)
    await makeItem('Milk')
    renderAt('/')
    const select = await screen.findByRole('button', { name: 'Select' })
    const search = screen.getByRole('button', { name: 'Toggle search' })
    expect(follows(search, select)).toBe(true)
  })
})
