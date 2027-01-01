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
import { mockScreen } from '@/test/viewport'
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
  vi.restoreAllMocks()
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

// Each test mounts the real route (`routeTree`). Alone the page shows in
// under 0.5 s, but under a full pre-push run on a loaded machine the mount
// went past the 1 s default of `findBy*`, in a different test each run
// ("Unable to find role=button name Select"). Only this first wait, for the
// page mount, gets 5 s; every later assertion keeps the default wait.
const MOUNT_TIMEOUT = 5000
const findSelectAfterMount = () =>
  screen.findByRole('button', { name: 'Select' }, { timeout: MOUNT_TIMEOUT })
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

    // When the list has rendered (the page mount: no Select to wait for)
    expect(
      await screen.findByText('Milk', {}, { timeout: MOUNT_TIMEOUT }),
    ).toBeInTheDocument()

    // Then there is no Select button (B3)
    expect(selectButton()).toBeNull()
  })

  it('household member who is a participant here sees Select', async () => {
    // Given a household member with the participant role here (owner answer O4)
    await makeItem('Milk')
    asLocationRole('participant', 'member')
    renderAt(await view.path())

    // Then Select shows
    expect(await findSelectAfterMount()).toBeVisible()
  })

  it('user can pick items by tapping the cards, and Cancel ends Select mode', async () => {
    await makeItem('Milk')
    await makeItem('Bread')
    const user = userEvent.setup()
    renderAt(await view.path())

    // When Select is pressed and the Milk card is tapped
    await user.click(await findSelectAfterMount())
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
    await user.click(await findSelectAfterMount())
    await search(user, 'mi')

    // Then the tail row Mints shows (present first), with no checkbox (B4)
    expect(await screen.findByText('Mints')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeVisible()
    expect(screen.queryByRole('checkbox', { name: 'Select Mints' })).toBeNull()
  })

  it('user picks only the shown rows with the Select all shown checkbox, and keeps hidden picks', async () => {
    await makeItem('Milk')
    await makeItem('Bread')
    await makeItem('Butter')
    const user = userEvent.setup()
    renderAt(await view.path())

    // Given Bread picked
    await user.click(await findSelectAfterMount())
    await user.click(screen.getByRole('checkbox', { name: 'Select Bread' }))

    // When a search shows only Milk, and Select all shown is pressed
    await search(user, 'milk')
    await waitFor(() => expect(screen.queryByText('Butter')).toBeNull())
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown' }))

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

  // Owner rule 2026-12-31 (design guide *Patterns › List Toolbars*, *The
  // select-all checkbox*): outside Select mode Select all shows only on a
  // filtered list, but in Select mode it shows always, so a bulk action can
  // pick everything with no filter first.
  it('user sees Select all shown in Select mode with no search and no filter', async () => {
    // Given two items and no search or filter
    await makeItem('Milk')
    await makeItem('Bread')
    const user = userEvent.setup()
    renderAt(await view.path())

    // When the user turns on Select mode
    await user.click(await findSelectAfterMount())

    // Then Select all shown is there, and it picks both items
    const all = screen.getByRole('checkbox', { name: 'Select all shown' })
    await user.click(all)
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Bread' })).toBeChecked()
  })

  it('user sees the select-all checkbox unchecked, mixed, then checked', async () => {
    await makeItem('Milk')
    await makeItem('Bread')
    const user = userEvent.setup()
    renderAt(await view.path())
    await user.click(await findSelectAfterMount())
    const all = screen.getByRole('checkbox', { name: 'Select all shown' })

    // Given nothing picked: unchecked
    expect(all).toHaveAttribute('aria-checked', 'false')
    // When one of two shown items is picked: mixed
    await user.click(screen.getByRole('checkbox', { name: 'Select Milk' }))
    expect(all).toHaveAttribute('aria-checked', 'mixed')
    // When the other one is picked too: checked
    await user.click(screen.getByRole('checkbox', { name: 'Select Bread' }))
    expect(all).toHaveAttribute('aria-checked', 'true')
  })

  it('user clears the shown picks with the checked select-all box, and keeps hidden picks', async () => {
    await makeItem('Milk')
    await makeItem('Bread')
    await makeItem('Butter')
    const user = userEvent.setup()
    renderAt(await view.path())

    // Given all three picked
    await user.click(await findSelectAfterMount())
    const all = screen.getByRole('checkbox', { name: 'Select all shown' })
    await user.click(all)
    expect(
      within(selectBar() as HTMLElement).getByText('3 selected'),
    ).toBeInTheDocument()

    // When a search shows only Milk, and the box is pressed (checked: all
    // shown are picked)
    await search(user, 'milk')
    await waitFor(() => expect(screen.queryByText('Butter')).toBeNull())
    expect(all).toHaveAttribute('aria-checked', 'true')
    await user.click(all)

    // Then only Milk is unpicked; the hidden Bread and Butter stay (O3)
    expect(
      within(selectBar() as HTMLElement).getByText('2 selected'),
    ).toBeInTheDocument()
    expect(all).toHaveAttribute('aria-checked', 'false')
    await search(user, '')
    expect(
      await screen.findByRole('checkbox', { name: 'Select Milk' }),
    ).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Bread' })).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Select Butter' }),
    ).toBeChecked()
  })

  it('user sees the select-all checkbox off when a search shows no item', async () => {
    await makeItem('Milk')
    const user = userEvent.setup()
    renderAt(await view.path())
    await user.click(await findSelectAfterMount())
    const all = screen.getByRole('checkbox', { name: 'Select all shown' })
    expect(all).toBeEnabled()

    // When a search matches nothing in the list
    await search(user, 'zzz')
    await waitFor(() => expect(screen.queryByText('Milk')).toBeNull())

    // Then the box is unchecked and off
    expect(all).toBeDisabled()
    expect(all).toHaveAttribute('aria-checked', 'false')
  })

  // Main session review M1 of tasks B.7 and B.8: picks made at one location
  // must never become edits at another one.
  it('user leaves Select mode when the active location changes', async () => {
    // A desktop screen: in Select mode the bar replaces row 1, so the page
    // has no switcher of its own. Only the desktop sidebar has one. On a
    // phone the shelf, vendor and recipe views have no sidebar at all since
    // 2026-12-05 (`isFullscreenPage`), so the location cannot change from
    // this page there.
    mockScreen({ desktop: true })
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
    await user.click(await findSelectAfterMount())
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
    await user.click(await findSelectAfterMount())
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
    await user.click(await findSelectAfterMount())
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
    // A desktop screen: in Select mode the bar replaces row 1, so the page
    // has no switcher of its own. Only the desktop sidebar has one. On a
    // phone the shelf, vendor and recipe views have no sidebar at all since
    // 2026-12-05 (`isFullscreenPage`), so the location cannot change from
    // this page there.
    mockScreen({ desktop: true })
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
    await user.click(await findSelectAfterMount())
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown' }))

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
    await user.click(await findSelectAfterMount())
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

// The two header rows (bulk edit polish, design BP1 to BP3, BP7 and BP8).
// The header is `ListHeaderRows`: row 1 (or the Select mode bar), row 2,
// one line. Row 2 is the `Toolbar` that holds the sort button.
const sortButton = () =>
  screen.getByRole('button', { name: 'Sort by criteria' })
const row2Of = () => sortButton().closest('.px-3') as HTMLElement
const headerOf = () => row2Of().parentElement as HTMLElement

describe.each(views)('$name header rows', (view) => {
  it('user sees row 2 in groups: sort, filters then search, view options, and Select last', async () => {
    await makeItem('Milk')
    renderAt(await view.path())
    const select = await findSelectAfterMount()
    const row2 = row2Of()
    expect(row2).toContainElement(select)
    const names = within(row2)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent)
    // The groups of row 2 (design guide, List Toolbars): search is the last
    // of the filter group, relations is a view option, Select an action
    // Relations (a view option) comes right after search. Only the Pantry
    // list has the filters toggle, right before search
    const search = names.indexOf('Toggle search')
    expect(names.indexOf('Toggle relations')).toBe(search + 1)
    if (view.name === 'Pantry list') {
      expect(names.indexOf('Toggle filters')).toBe(search - 1)
    }
    expect(names[names.length - 1]).toBe('Select')
    // Row 2 has no background and no border; the 1px line follows it
    expect(row2).toHaveAttribute('data-toolbar-row', 'row2')
    expect(row2).not.toHaveClass('bg-background-surface')
    expect(row2).not.toHaveClass('border-b-2')
    expect(headerOf().lastElementChild).toHaveClass('h-px')
  })

  it('user sees the Select mode bar in place of row 1, and row 2 stays', async () => {
    // Given two items, one picked
    await makeItem('Milk')
    await makeItem('Bread')
    const user = userEvent.setup()
    renderAt(await view.path())
    const select = await findSelectAfterMount()
    const header = headerOf()
    const row1 = header.firstElementChild as HTMLElement
    expect(row1).toHaveClass('bg-background-surface', 'border-b-2')
    const row1Buttons = within(row1).getAllByRole('button')
    expect(row1Buttons.length).toBeGreaterThan(0)

    // When Select mode is on and Milk is picked
    await user.click(select)
    await user.click(screen.getByText('Milk'))

    // Then the bar is the first row of the header, and row 1's buttons
    // (switcher, view toggle or Back, Add) are gone
    // (on a detail view after the page title, kept as a sr-only h1)
    const bar = selectBar() as HTMLElement
    const first = header.firstElementChild
    expect(first?.tagName === 'H1' ? first.nextElementSibling : first).toBe(bar)
    for (const button of row1Buttons) expect(button).not.toBeInTheDocument()
    expect(within(bar).getByText('1 selected')).toBeInTheDocument()
    for (const name of ['Cancel', 'Edit']) {
      expect(within(bar).getByRole('button', { name })).toBeInTheDocument()
    }
    // The select-all row is in the header, under row 2 and above the line,
    // so it does not scroll with the list (owner answer A1). It is a subrow,
    // so one subrow line sits between row 2 and it (toolbar subrow lines
    // design), and the header's own line follows it
    const all = screen.getByRole('checkbox', { name: 'Select all shown' })
    expect(header).toContainElement(all)
    const row = all.parentElement as HTMLElement
    const lineAbove = row.previousElementSibling
    expect(lineAbove).toHaveAttribute('data-subrow-line')
    expect(lineAbove?.previousElementSibling).toBe(row2Of())
    expect(row.nextElementSibling).toHaveClass('h-px')
    expect(row.nextElementSibling).toBe(header.lastElementChild)
    // Row 2 stays (owner answer P3)
    expect(header).toContainElement(sortButton())
    expect(header).toContainElement(
      screen.getByRole('button', { name: 'Select' }),
    )
  })

  it('user sees no bottom bar, and the bar buttons at the default size', async () => {
    await makeItem('Milk')
    const user = userEvent.setup()
    renderAt(await view.path())
    await user.click(await findSelectAfterMount())
    const bar = selectBar() as HTMLElement

    // No bar with the old top line at the bottom of the page
    expect(document.querySelector('.border-t-2')).toBeNull()

    // No bar button has the small size (h-7)
    for (const button of within(bar).getAllByRole('button')) {
      expect(button).not.toHaveClass('h-7')
      expect(button).toHaveClass('h-8')
    }
  })
})

// The detail views' page title is the `h1` in row 1. In Select mode the bar
// takes the place of row 1, so the title must still be ONE `h1` (review of
// bulk edit polish PR B, note 1).
const detailViews = [
  { ...views[1], title: 'Fridge' },
  { ...views[2], title: 'Corner shop' },
  { ...views[3], title: 'Breakfast' },
] as const

describe.each(detailViews)('$name page title and Esc', (view) => {
  it('user still has exactly one page heading with the view title in Select mode', async () => {
    await makeItem('Milk')
    const user = userEvent.setup()
    renderAt(await view.path())
    const titles = () =>
      screen.queryAllByRole('heading', { level: 1, name: view.title })
    await findSelectAfterMount()
    expect(titles()).toHaveLength(1)

    // When Select mode is on (the bar replaces row 1)
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(selectBar()).not.toBeNull()

    // Then there is still exactly one h1 with the title
    expect(titles()).toHaveLength(1)
  })

  it('user leaves Select mode with Esc, and the focus goes to the Select toggle', async () => {
    await makeItem('Milk')
    const user = userEvent.setup()
    renderAt(await view.path())
    await user.click(await findSelectAfterMount())
    await user.click(screen.getByText('Milk'))
    screen.getByRole('checkbox', { name: 'Select Milk' }).focus()

    await user.keyboard('{Escape}')

    expect(selectBar()).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Select' })
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('Pantry list page heading', () => {
  it('user keeps the same level-1 headings in Select mode', async () => {
    await makeItem('Milk')
    const user = userEvent.setup()
    renderAt('/')
    await findSelectAfterMount()
    const names = () =>
      screen
        .queryAllByRole('heading', { level: 1 })
        .map((heading) => heading.textContent)
    const before = names()
    // The Pantry list has no h1 of its own: the app's h1 ("Player 1
    // Inventory") lives in the layout (sr-only on a phone) and the sidebar
    expect(before.length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(selectBar()).not.toBeNull()
    expect(names()).toEqual(before)
  })
})

describe('shelf view header line', () => {
  it('user sees the line under row 2 outside the scroll area', async () => {
    await makeItem('Milk')
    await makeItem('Bread')
    renderAt(await views[1].path())
    await findSelectAfterMount()
    const line = headerOf().lastElementChild as HTMLElement
    expect(line).toHaveClass('h-px')
    // The scroll area is the element that holds the cards
    const scroll = screen.getByText('Milk').closest('.overflow-y-auto')
    expect(scroll).not.toBeNull()
    expect(scroll).not.toContainElement(line)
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

    // When the Select all shown checkbox is pressed
    await user.click(await findSelectAfterMount())
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeVisible()
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown' }))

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
    await user.click(await findSelectAfterMount())
    await user.click(await screen.findByText('1 vendor'))

    // Then Milk is picked
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeChecked()
  })
})

// The Tab order follows the two rows at every width (bulk edit polish,
// BP2; it replaced `stackOnPhone`, whose phone and wide tests are gone):
// row 1 (switcher, view toggle, Add), then row 2 (sort, filters, search, view options, Select).
describe('Pantry list toolbar Tab order', () => {
  const follows = (a: HTMLElement, b: HTMLElement) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it('user tabs to Add before the sort buttons, and to Select after Search', async () => {
    await makeItem('Milk')
    renderAt('/')
    const select = await findSelectAfterMount()
    const add = screen.getByRole('button', { name: 'Add item' })
    const sort = screen.getByRole('button', { name: 'Sort by criteria' })
    const search = screen.getByRole('button', { name: 'Toggle search' })
    expect(follows(add, sort)).toBe(true)
    expect(follows(search, select)).toBe(true)
  })
})
