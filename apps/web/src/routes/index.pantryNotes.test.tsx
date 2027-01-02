import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createVendor,
  setLocationNote,
} from '@/db/operations'
import { NOTES_SEEN_KEY } from '@/lib/noteSeen'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import {
  asLocationRole,
  asRoleLoading,
  resetRole,
} from '@/test/rolePermissions'
import {
  DEFAULT_LOCATION_ID,
  type NoteTarget,
  noteTargetKey,
  noteTargetOfGroup,
} from '@/types'

// Notes on the Pantry pages (notes design 10.3; plan task 7.3). Local mode,
// real Dexie. Every fixture has a note with the same target at ANOTHER
// location (Cabin) and a note for another target at THIS location (T17), so a
// page that reads the wrong place shows a wrong note.

vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

const HOME = DEFAULT_LOCATION_ID

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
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

function stockItem(
  name: string,
  extra: { vendorIds?: string[] } = {},
  locationId = HOME,
) {
  return createItem(
    {
      name,
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
      ...extra,
    },
    locationId,
  )
}

const note = (locationId: string, target: NoteTarget, text: string) =>
  setLocationNote(locationId, target, text, null)

/** Mark every stored note as seen on this device, so no dot shows. */
async function markAllSeen() {
  const rows = await db.locationNotes.toArray()
  localStorage.setItem(
    NOTES_SEEN_KEY,
    JSON.stringify(
      Object.fromEntries(
        rows.map((n) => [
          `${n.locationId}|${n.targetKey}`,
          n.updatedAt.toISOString(),
        ]),
      ),
    ),
  )
}

async function openNotes(name: RegExp | string = /^Notes/) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name }, APP_LOAD_WAIT))
  return { user, panel: screen.getByRole('region', { name: 'Notes' }) }
}

describe('Pantry notes', APP_TEST_TIMEOUT, () => {
  let cabinId: string

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.shelves.clear(),
      db.recipes.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
      db.shoppingCarts.clear(),
      db.cartItems.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem('e2e-skip-onboarding', 'true')
    cabinId = (await createLocation('Cabin')).id
  })

  afterEach(() => resetRole())

  it('user can add a location note on the Pantry list', async () => {
    // Given the Pantry list with no note yet: the button is an outline,
    // named "empty"
    await stockItem('Milk')
    renderAt('/')

    // When the user opens the notes and writes the location note
    const { user, panel } = await openNotes('Notes, empty')
    expect(
      screen.getByRole('button', { name: 'Notes, empty' }),
    ).toHaveAttribute('data-note-state', 'empty')
    await user.click(within(panel).getByRole('button', { name: 'Add a note' }))
    await user.type(
      within(panel).getByLabelText('Add a note'),
      'Fridge is full',
    )
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    // Then the note shows, and it is stored for this location
    // (queried again on each try: the card swaps the editor for the text, so
    // an element found once can be replaced before the assertion)
    await waitFor(
      () =>
        expect(
          within(screen.getByRole('region', { name: 'Notes' })).getByText(
            'Fridge is full',
          ),
        ).toBeInTheDocument(),
      APP_LOAD_WAIT,
    )
    const rows = await db.locationNotes.toArray()
    expect(rows).toMatchObject([
      { locationId: HOME, targetKey: 'location', text: 'Fridge is full' },
    ])
    // And the button is filled now, and its name drops "empty" (queried
    // again on each try: the notes query reads again after the save, and on
    // a busy machine the button can still say "Notes, empty" for a moment)
    await waitFor(
      () =>
        expect(screen.getByRole('button', { name: 'Notes' })).toHaveAttribute(
          'data-note-state',
          'filled',
        ),
      APP_LOAD_WAIT,
    )
  })

  it('user sees the location note and the vendor note in the Pantry vendor view, and no other place', async () => {
    // Given Costco notes at Home and at Cabin, and a shelf note at Home
    const costco = await createVendor('Costco')
    await stockItem('Milk', { vendorIds: [costco.id] })
    await note(HOME, { kind: 'location' }, 'Home note')
    await note(HOME, { kind: 'vendor', id: costco.id }, 'Costco at home')
    await note(cabinId, { kind: 'vendor', id: costco.id }, 'Costco at cabin')
    await note(cabinId, { kind: 'location' }, 'Cabin note')
    await note(HOME, { kind: 'shelf', id: null }, 'Unsorted shelf note')
    renderAt(`/?groupBy=vendor&id=${costco.id}`)

    // When the user opens the notes
    const { panel } = await openNotes()

    // Then the location note comes first, then the Costco note at Home
    const headings = within(panel)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(headings).toEqual(['Note for My Home', 'Note for Costco at My Home'])
    expect(within(panel).getByText('Home note')).toBeInTheDocument()
    expect(within(panel).getByText('Costco at home')).toBeInTheDocument()
    expect(within(panel).queryByText('Costco at cabin')).toBeNull()
    expect(within(panel).queryByText('Cabin note')).toBeNull()
    expect(within(panel).queryByText('Unsorted shelf note')).toBeNull()
  })

  it('user sees the No vendor note in the Pantry "No vendor" view', async () => {
    // Given the vendor:none note at Home (the No vendor cart's note too, L2)
    // and at Cabin, and a real vendor's note at Home
    const costco = await createVendor('Costco')
    await stockItem('Rice')
    await note(HOME, { kind: 'vendor', id: null }, 'No vendor at home')
    await note(cabinId, { kind: 'vendor', id: null }, 'No vendor at cabin')
    await note(HOME, { kind: 'vendor', id: costco.id }, 'Costco at home')
    renderAt('/?groupBy=vendor&id=unsorted')

    const { panel } = await openNotes()
    expect(
      within(panel).getByRole('heading', {
        name: 'Note for items with no vendor at My Home',
      }),
    ).toBeInTheDocument()
    expect(within(panel).getByText('No vendor at home')).toBeInTheDocument()
    expect(within(panel).queryByText('No vendor at cabin')).toBeNull()
    expect(within(panel).queryByText('Costco at home')).toBeNull()
  })

  it('user sees the Unsorted note in the Pantry shelf view', async () => {
    await stockItem('Rice')
    await note(HOME, { kind: 'shelf', id: null }, 'Unsorted at home')
    await note(cabinId, { kind: 'shelf', id: null }, 'Unsorted at cabin')
    await note(HOME, { kind: 'vendor', id: null }, 'No vendor at home')
    renderAt('/?groupBy=shelf&id=unsorted')

    const { panel } = await openNotes()
    expect(within(panel).getByText('Unsorted at home')).toBeInTheDocument()
    expect(within(panel).queryByText('Unsorted at cabin')).toBeNull()
    expect(within(panel).queryByText('No vendor at home')).toBeNull()
  })

  it('user sees the shelf note in a Pantry shelf view', async () => {
    const milk = await stockItem('Milk')
    const fridge = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })
    await note(HOME, { kind: 'shelf', id: fridge.id }, 'Fridge at home')
    await note(cabinId, { kind: 'shelf', id: fridge.id }, 'Fridge at cabin')
    renderAt(`/?groupBy=shelf&id=${fridge.id}`)

    const { panel } = await openNotes()
    expect(
      within(panel).getByRole('heading', {
        name: 'Note for Fridge at My Home',
      }),
    ).toBeInTheDocument()
    expect(within(panel).getByText('Fridge at home')).toBeInTheDocument()
    expect(within(panel).queryByText('Fridge at cabin')).toBeNull()
  })

  it('user sees the "Not added to recipe" note and a recipe note in the Pantry recipe views', async () => {
    const rice = await stockItem('Rice')
    const curry = await createRecipe({
      name: 'Curry',
      items: [{ itemId: rice.id, defaultAmount: 1 }],
    })
    await stockItem('Salt')
    await note(HOME, { kind: 'recipe', id: null }, 'No recipe at home')
    await note(HOME, { kind: 'recipe', id: curry.id }, 'Curry at home')
    await note(cabinId, { kind: 'recipe', id: curry.id }, 'Curry at cabin')
    renderAt('/?groupBy=recipe&id=unsorted')

    const { panel } = await openNotes()
    expect(within(panel).getByText('No recipe at home')).toBeInTheDocument()
    expect(within(panel).queryByText('Curry at home')).toBeNull()
  })

  it("user sees the shelf description in the Pantry shelf view, and not another shelf's", async () => {
    // Given two shelves with different descriptions
    // (Pantry is first in the shelf order, so "the first shelf" is never
    // the page's)
    const milk = await stockItem('Milk')
    const pantry = await createShelf({
      name: 'Pantry',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    const fridge = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 1,
      itemIds: [milk.id],
    })
    await db.shelves.update(fridge.id, { description: 'Top shelf is cold.' })
    await db.shelves.update(pantry.id, { description: 'Dry food only.' })
    renderAt(`/?groupBy=shelf&id=${fridge.id}`)

    // When the user opens the notes of the Fridge view
    const { panel } = await openNotes()
    const card = within(panel).getByRole('region', { name: 'About Fridge' })

    // Then the Fridge card shows its own description only
    expect(card).toHaveTextContent('Top shelf is cold.')
    expect(within(panel).queryByText('Dry food only.')).toBeNull()
  })

  it('user sees no shelf description in the Unsorted view', async () => {
    await stockItem('Rice')
    const fridge = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    await db.shelves.update(fridge.id, { description: 'Top shelf is cold.' })
    renderAt('/?groupBy=shelf&id=unsorted')

    const { panel } = await openNotes()
    expect(
      within(panel).getByRole('heading', {
        name: 'Note for unsorted items at My Home',
      }),
    ).toBeInTheDocument()
    expect(within(panel).queryByText('Top shelf is cold.')).toBeNull()
  })

  it("user sees the recipe description in the Pantry recipe view, and not another recipe's", async () => {
    // (Apple pie first by name and by creation, so "the first recipe"
    // is never the page's)
    const rice = await stockItem('Rice')
    const pie = await createRecipe({ name: 'Apple pie', items: [] })
    const curry = await createRecipe({
      name: 'Curry',
      items: [{ itemId: rice.id, defaultAmount: 1 }],
    })
    await db.recipes.update(curry.id, { description: 'Mild blocks only.' })
    await db.recipes.update(pie.id, { description: 'Use the big pot.' })
    renderAt(`/?groupBy=recipe&id=${curry.id}`)

    const { panel } = await openNotes()
    const card = within(panel).getByRole('region', { name: 'About Curry' })
    expect(card).toHaveTextContent('Mild blocks only.')
    expect(within(panel).queryByText('Use the big pot.')).toBeNull()
  })

  it('user sees the vendor description and links in the Pantry vendor view', async () => {
    const costco = await createVendor('Costco', HOME, {
      links: [{ url: 'https://www.costco.com.tw/', kind: 'store-list' }],
    })
    await db.vendors.update(costco.id, { description: 'Bring the card.' })
    await stockItem('Milk', { vendorIds: [costco.id] })
    renderAt(`/?groupBy=vendor&id=${costco.id}`)

    const { panel } = await openNotes()
    const card = within(panel).getByRole('region', { name: 'About Costco' })
    expect(card).toHaveTextContent('Bring the card.')
    expect(
      within(card).getByRole('link', {
        name: 'Store list (opens in a new tab)',
      }),
    ).toHaveAttribute('target', '_blank')
  })

  it('user sees the location description on the Pantry list notes', async () => {
    await db.locations.update(HOME, { description: 'Kitchen and hall.' })
    await db.locations.update(cabinId, { description: 'The shed.' })
    await stockItem('Milk')
    renderAt('/')

    const { panel } = await openNotes()
    expect(
      within(panel).getByRole('region', { name: 'About My Home' }),
    ).toHaveTextContent('Kitchen and hall.')
    expect(within(panel).queryByText('The shed.')).toBeNull()
  })

  it('location viewer sees the notes button when only the location has a description', async () => {
    // Given a viewer at My Home, no note anywhere, and a location description
    asLocationRole('viewer')
    await db.locations.update(HOME, { description: 'Kitchen and hall.' })
    await stockItem('Milk')
    renderAt('/')

    // Then the button shows, still "empty" (a description is not a note)
    const button = await screen.findByRole(
      'button',
      { name: 'Notes, empty' },
      APP_LOAD_WAIT,
    )
    expect(button).toHaveAttribute('data-note-state', 'empty')
    expect(button).not.toHaveAttribute('data-notes-new')
  })

  it('user sees a note mark only on the group cards with a note at this location', async () => {
    // Given Costco with a note here, Aldi with a note only at Cabin, and the
    // No vendor group with a note here
    const costco = await createVendor('Costco')
    const aldi = await createVendor('Aldi')
    await stockItem('Milk', { vendorIds: [costco.id] })
    await stockItem('Bread', { vendorIds: [aldi.id] })
    await stockItem('Rice')
    await note(HOME, { kind: 'vendor', id: costco.id }, 'Costco at home')
    await note(cabinId, { kind: 'vendor', id: aldi.id }, 'Aldi at cabin')
    await note(HOME, { kind: 'vendor', id: null }, 'No vendor at home')
    renderAt('/?groupBy=vendor')

    // Then (each card present first) only Costco and No vendor say "Has a note"
    const costcoCard = await screen.findByRole(
      'button',
      { name: 'Costco' },
      APP_LOAD_WAIT,
    )
    await waitFor(() =>
      expect(costcoCard).toHaveAccessibleDescription(/Has a note/),
    )
    expect(
      screen.getByRole('button', { name: 'No vendor' }),
    ).toHaveAccessibleDescription(/Has a note/)
    expect(
      screen.getByRole('button', { name: 'Aldi' }),
    ).not.toHaveAccessibleDescription(/Has a note/)
  })

  it('user sees the new dot until they open the notes', async () => {
    // Given a note this device has not shown (local notes have no author)
    await stockItem('Milk')
    await note(HOME, { kind: 'location' }, 'Fridge is full')
    renderAt('/')

    // Then the button says "new" until the panel opens
    const { user } = await openNotes('Notes, new')
    // The button toggles: pressing it again closes the panel
    await user.click(screen.getByRole('button', { name: 'Notes' }))
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Notes' })).toBeInTheDocument()
    expect(localStorage.getItem(NOTES_SEEN_KEY)).toContain(`${HOME}|location`)
  })

  it('user can close the notes with the top bar button, and the list does not move while they are open', async () => {
    // Given a note at My Home
    await stockItem('Milk')
    await note(HOME, { kind: 'location' }, 'Fridge is full')
    await markAllSeen()
    renderAt('/')

    // When the user opens the notes from the top bar
    const { user, panel } = await openNotes('Notes')
    const button = screen.getByRole('button', { name: 'Notes' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toHaveAttribute('aria-controls', panel.id)

    // Then the panel lies over the list: it is outside the flow, and the
    // list behind it is inert, so nothing behind it takes a click or a Tab
    expect(panel).toHaveAttribute('data-notes-placement', 'overlay')
    const milk = screen.getByText('Milk')
    expect(milk.closest('[inert]')).not.toBeNull()

    // And pressing the button again closes it, and the list is usable again
    await user.click(button)
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Milk').closest('[inert]')).toBeNull()
  })

  it('location viewer reads the note but has no Edit', async () => {
    asLocationRole('viewer')
    await stockItem('Milk')
    await note(HOME, { kind: 'location' }, 'Fridge is full')
    await markAllSeen()
    renderAt('/')

    const { panel } = await openNotes('Notes')
    expect(within(panel).getByText('Fridge is full')).toBeInTheDocument()
    expect(
      within(panel).queryByRole('button', { name: 'Edit note' }),
    ).toBeNull()
    expect(
      within(panel).getByText('You can read this note, but not change it.'),
    ).toBeInTheDocument()
  })

  it('location viewer gets no notes button when no note applies here', async () => {
    asLocationRole('viewer')
    const costco = await createVendor('Costco')
    await stockItem('Milk', { vendorIds: [costco.id] })
    // A location note at ANOTHER location only, and a Costco note here
    await note(cabinId, { kind: 'location' }, 'Cabin note')
    await note(HOME, { kind: 'vendor', id: costco.id }, 'Costco here')
    renderAt('/?groupBy=vendor')

    // Something PRESENT from the notes read first: the Costco card's mark.
    // So the notes have loaded, and the missing button is not the loading
    // state
    const costcoCard = await screen.findByRole(
      'button',
      { name: 'Costco' },
      APP_LOAD_WAIT,
    )
    await waitFor(() =>
      expect(costcoCard).toHaveAccessibleDescription(/Has a note/),
    )
    expect(screen.queryByRole('button', { name: /^Notes/ })).toBeNull()
  })

  it('user does not see the read-only line while the location role loads', async () => {
    // The roles are still loading: no edit, but also no claim that the
    // person is a viewer (useActiveLocationRights: isViewerHere)
    asRoleLoading()
    await stockItem('Milk')
    await note(HOME, { kind: 'location' }, 'Fridge is full')
    await markAllSeen()
    renderAt('/')

    const { panel } = await openNotes('Notes')
    expect(within(panel).getByText('Fridge is full')).toBeInTheDocument()
    expect(
      within(panel).queryByRole('button', { name: 'Edit note' }),
    ).toBeNull()
    expect(
      within(panel).queryByText('You can read this note, but not change it.'),
    ).toBeNull()
  })

  it('user switching the location and discarding closes the notes and never saves a draft at the new location', async () => {
    // Given the notes open at Home, with a draft typed
    await stockItem('Milk')
    renderAt('/')
    const { user, panel } = await openNotes('Notes, empty')
    await user.click(within(panel).getByRole('button', { name: 'Add a note' }))
    await user.type(within(panel).getByLabelText('Add a note'), 'Typed at home')

    // When the user switches to Cabin
    await user.click(
      within(screen.getByRole('main')).getByRole('button', {
        name: /switch location/i,
      }),
    )
    await user.click(await screen.findByRole('menuitem', { name: /Cabin/ }))

    // And Discards the draft in the dialog (since 2026-12-13 a switch asks
    // first; routes/shopping/notes.test.tsx tests Cancel)
    await user.click(
      within(
        await screen.findByRole('alertdialog', { name: 'Unsaved note' }),
      ).getByRole('button', { name: 'Discard' }),
    )

    // Then the panel is closed, with its draft
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull(),
    )
    expect(screen.queryByLabelText('Add a note')).toBeNull()
    // And if a Save is still on screen anyway, pressing it writes nothing
    // at Cabin
    const save = screen.queryByRole('button', { name: 'Save' })
    if (save) await user.click(save)
    expect(
      await db.locationNotes.where('locationId').equals(cabinId).toArray(),
    ).toEqual([])
  })

  it('keys the vendor view note the same way as the No vendor cart', () => {
    // Both web "none" group ids map to vendor:none (L2, L3, T13): the No
    // vendor cart ('no-vendor') and the Pantry "No vendor" view ('unsorted')
    const cart = noteTargetOfGroup('vendor', 'no-vendor')
    const view = noteTargetOfGroup('vendor', 'unsorted')
    expect(cart).toEqual({ kind: 'vendor', id: null })
    expect(noteTargetKey(cart)).toBe('vendor:none')
    expect(noteTargetKey(view)).toBe(noteTargetKey(cart))
  })
})
