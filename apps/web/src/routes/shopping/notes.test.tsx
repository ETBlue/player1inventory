import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createItem,
  createLocation,
  createVendor,
  setCartDescription,
  setLocationNote,
  updateLocation,
} from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// Notes on the Shopping list and the cart page (notes design 10.3, L2, L3;
// plan task 7.3). Local mode, real Dexie. Each fixture has a note with the
// same target at ANOTHER location (Cabin) (T17).

const HOME = DEFAULT_LOCATION_ID

function renderAt(path: string, entries?: string[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: entries ?? [path] }),
    context: { queryClient },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { queryClient, router }
}

function stockItem(name: string, vendorIds: string[] = []) {
  return createItem(
    {
      name,
      tagIds: [],
      vendorIds,
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    },
    HOME,
  )
}

describe('Shopping notes', APP_TEST_TIMEOUT, () => {
  let cabinId: string

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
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

  it('user can write a note on the cart page, stored as the location x vendor note', async () => {
    const costco = await createVendor('Costco')
    await stockItem('Milk', [costco.id])
    renderAt(`/shopping/${costco.id}`)

    const user = userEvent.setup()
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Notes, empty' },
        APP_LOAD_WAIT,
      ),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    // The location note first, then the cart note
    const cartCard = within(panel)
      .getByRole('heading', { name: 'Note for Costco at My Home' })
      .closest('article')
    if (!cartCard) throw new Error('no cart note card')
    await user.click(
      within(cartCard as HTMLElement).getByRole('button', {
        name: 'Add a note',
      }),
    )
    await user.type(screen.getByLabelText('Add a note'), 'Big bags')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(async () =>
      expect(await db.locationNotes.toArray()).toMatchObject([
        {
          locationId: HOME,
          targetKey: `vendor:${costco.id}`,
          text: 'Big bags',
        },
      ]),
    )
  })

  it('user sees the No vendor note on the No vendor cart page, the same note as the Pantry "No vendor" view', async () => {
    await stockItem('Rice')
    await setLocationNote(
      HOME,
      { kind: 'vendor', id: null },
      'No vendor here',
      null,
    )
    await setLocationNote(
      cabinId,
      { kind: 'vendor', id: null },
      'No vendor at cabin',
      null,
    )
    renderAt('/shopping/no-vendor')

    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    expect(within(panel).getByText('No vendor here')).toBeInTheDocument()
    expect(within(panel).queryByText('No vendor at cabin')).toBeNull()
  })

  it('user sees a note mark only on the cart cards with a note at this location', async () => {
    const costco = await createVendor('Costco')
    const aldi = await createVendor('Aldi')
    await stockItem('Milk', [costco.id])
    await stockItem('Bread', [aldi.id])
    await setLocationNote(
      HOME,
      { kind: 'vendor', id: costco.id },
      'Costco here',
      null,
    )
    await setLocationNote(
      cabinId,
      { kind: 'vendor', id: aldi.id },
      'Aldi at cabin',
      null,
    )
    renderAt('/shopping')

    await screen.findByRole('button', { name: /^Aldi/ }, APP_LOAD_WAIT)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Costco.*Has a note/ }),
      ).toBeInTheDocument(),
    )
    expect(
      screen.getByRole('button', { name: /^Aldi/ }),
    ).not.toHaveAccessibleName(/Has a note/)
  })

  it("user sees the vendor description and links in the cart page notes, and not another vendor's", async () => {
    // Given two vendors with different descriptions; Costco has links
    const costco = await createVendor('Costco', HOME, {
      links: [
        { url: 'https://www.costco.com.tw/', kind: 'online-shop' },
        { url: 'https://www.costco.com.tw/flyer', kind: 'website' },
      ],
    })
    const aldi = await createVendor('Aldi')
    await db.vendors.update(costco.id, { description: 'Bring the card.' })
    await db.vendors.update(aldi.id, { description: 'Closed on Sundays.' })
    await stockItem('Milk', [costco.id])
    renderAt(`/shopping/${costco.id}`)

    // When the user opens the notes on the Costco cart
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    const card = within(panel).getByRole('region', { name: 'About Costco' })

    // Then the Costco card shows its description and its two links
    expect(card).toHaveTextContent('Bring the card.')
    const links = within(card).getByRole('list', { name: 'Links of Costco' })
    expect(within(links).getAllByRole('link')).toHaveLength(2)
    expect(within(links).getByText('Online shop')).toBeInTheDocument()
    // And never Aldi's
    expect(within(panel).queryByText('Closed on Sundays.')).toBeNull()
  })

  it("user sees the vendor description first, then the cart's description and link, and not another location's", async () => {
    // Given Costco with a description, and a cart description at My Home and
    // another one at Cabin
    const costco = await createVendor('Costco')
    await db.vendors.update(costco.id, { description: 'Bring the card.' })
    await setCartDescription(HOME, costco.id, {
      description: 'The Neihu branch.',
      links: [
        { url: 'https://maps.example.com/neihu', kind: 'custom', title: 'Map' },
      ],
    })
    await setCartDescription(cabinId, costco.id, {
      description: 'The Cabin branch.',
    })
    await stockItem('Milk', [costco.id])
    renderAt(`/shopping/${costco.id}`)

    // When the user opens the notes on the Costco cart
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    const cartCard = await within(panel).findByRole('region', {
      name: 'About Costco at My Home',
    })

    // Then the vendor card comes first, and the cart card has its text and link
    const order = Array.from(panel.querySelectorAll('h3')).map(
      (h) => h.textContent,
    )
    expect(order.slice(-2)).toEqual(['About Costco', 'About Costco at My Home'])
    expect(cartCard).toHaveTextContent('The Neihu branch.')
    expect(
      within(
        within(cartCard).getByRole('list', {
          name: 'Links of Costco at My Home',
        }),
      ).getByText('Map'),
    ).toBeInTheDocument()
    // And never the other location's text
    expect(within(panel).queryByText('The Cabin branch.')).toBeNull()
  })

  it('user sees the cart note and the cart description in one TW Mandarin format', async () => {
    // Given the app in TW Mandarin, and Costco with both descriptions
    onTestFinished(async () => {
      await i18n.changeLanguage('en')
    })
    await i18n.changeLanguage('tw')
    const costco = await createVendor('Costco')
    await db.vendors.update(costco.id, { description: 'Bring the card.' })
    await setCartDescription(HOME, costco.id, {
      description: 'The Neihu branch.',
      links: [{ url: 'https://maps.example.com/neihu', kind: 'website' }],
    })
    await stockItem('Milk', [costco.id])
    renderAt(`/shopping/${costco.id}`)

    // When the user opens the notes on the Costco cart
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^便條/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: '便條' })
    const cartBlock = await within(panel).findByRole('region', {
      name: '關於在My Home的Costco購物車',
    })

    // Then the vendor's own block has its own title, and the cart's has the same one as the Notes tab
    expect(
      Array.from(panel.querySelectorAll('h3')).map((h) => h.textContent),
    ).toEqual([
      'My Home的便條',
      '在My Home的Costco購物車便條',
      '關於Costco',
      '關於在My Home的Costco購物車',
    ])
    expect(
      within(cartBlock).getByRole('list', {
        name: 'My Home的Costco購物車的連結',
      }),
    ).toBeInTheDocument()
  })

  it('user sees no cart description on the No vendor cart', async () => {
    // Given a cart description for a vendor, and an item with no vendor
    const costco = await createVendor('Costco')
    await setCartDescription(HOME, costco.id, {
      description: 'The Neihu branch.',
    })
    await stockItem('Rice')
    renderAt('/shopping/no-vendor')

    // When the user opens the notes
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    expect(
      within(panel).getByRole('heading', {
        name: 'Note for items with no vendor at My Home',
      }),
    ).toBeInTheDocument()

    // Then no cart description shows
    expect(within(panel).queryByText('The Neihu branch.')).toBeNull()
  })

  it('user sees no vendor description on the No vendor cart', async () => {
    // Given a vendor with a description, and an item with no vendor
    const costco = await createVendor('Costco')
    await db.vendors.update(costco.id, { description: 'Bring the card.' })
    await stockItem('Rice')
    renderAt('/shopping/no-vendor')

    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    // The No vendor card shows (something present first) …
    expect(
      within(panel).getByRole('heading', {
        name: 'Note for items with no vendor at My Home',
      }),
    ).toBeInTheDocument()
    // … with no description and no link
    expect(within(panel).queryByText('Bring the card.')).toBeNull()
    expect(within(panel).queryByRole('list')).toBeNull()
  })

  it('user sees the location description on the location card of the Shopping list', async () => {
    // Given My Home has a description, and Cabin another one
    await updateLocation(HOME, { description: 'The kitchen and the hall.' })
    await updateLocation(cabinId, { description: 'The cabin shed.' })
    renderAt('/shopping')

    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const card = within(
      screen.getByRole('region', { name: 'Notes' }),
    ).getByRole('region', { name: 'About My Home' })
    expect(card).toHaveTextContent('The kitchen and the hall.')
    expect(card).not.toHaveTextContent('The cabin shed.')
  })

  it('user sees a new vendor description in an open panel after the vendors are read again', async () => {
    // Given the Costco cart with its notes open
    const costco = await createVendor('Costco')
    await db.vendors.update(costco.id, { description: 'Old text.' })
    await stockItem('Milk', [costco.id])
    const { queryClient } = renderAt(`/shopping/${costco.id}`)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    expect(await within(panel).findByText('Old text.')).toBeInTheDocument()

    // When another tab changes the description and the vendors are read
    // again (cloud: the live CATALOG event refetches GetVendors)
    await db.vendors.update(costco.id, { description: 'New text.' })
    await queryClient.invalidateQueries({ queryKey: ['vendors'] })

    // Then the open panel shows the new text
    expect(await within(panel).findByText('New text.')).toBeInTheDocument()
    expect(within(panel).queryByText('Old text.')).toBeNull()
  })

  it("user sees the location note and the cart note first, then one separator, then My Home's and Costco's descriptions", async () => {
    // Given a location note, a Costco note, and a description on each place
    const costco = await createVendor('Costco', HOME, {
      links: [{ url: 'https://www.costco.com.tw/', kind: 'online-shop' }],
    })
    await db.vendors.update(costco.id, { description: 'Bring the card.' })
    await updateLocation(HOME, { description: 'The kitchen.' })
    await setLocationNote(HOME, { kind: 'location' }, 'Buy milk', null)
    await setLocationNote(
      HOME,
      { kind: 'vendor', id: costco.id },
      'Big bags',
      null,
    )
    await stockItem('Milk', [costco.id])
    renderAt(`/shopping/${costco.id}`)

    // When the user opens the cart page notes
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Notes/ }, APP_LOAD_WAIT),
    )
    const panel = screen.getByRole('region', { name: 'Notes' })
    await within(panel).findByText('Big bags')

    // Then the order is the owner's: notes, separator, descriptions
    const order = Array.from(
      panel.querySelectorAll('h3, [data-notes-separator]'),
    ).map((el) => (el.tagName === 'H3' ? el.textContent : '---'))
    expect(order).toEqual([
      'Note for My Home',
      'Note for Costco at My Home',
      '---',
      'About My Home',
      'About Costco',
    ])
  })

  // Gap G4 of the notes descriptions design: closing the panel, or leaving
  // the page, asks before an unsaved draft is lost
  describe('an unsaved note draft in the panel', () => {
    async function openDraft(entries?: string[]) {
      const costco = await createVendor('Costco')
      await stockItem('Milk', [costco.id])
      const { router } = renderAt(`/shopping/${costco.id}`, entries)
      const user = userEvent.setup()
      const button = await screen.findByRole(
        'button',
        { name: 'Notes, empty' },
        APP_LOAD_WAIT,
      )
      await user.click(button)
      const panel = screen.getByRole('region', { name: 'Notes' })
      const cartCard = within(panel)
        .getByRole('heading', { name: 'Note for Costco at My Home' })
        .closest('article') as HTMLElement
      await user.click(
        within(cartCard).getByRole('button', { name: 'Add a note' }),
      )
      return { router, user, button, costco }
    }

    it('user is asked before the notes button closes a panel with an unsaved note', async () => {
      // Given a cart note being written at My Home
      const { user, button } = await openDraft()
      await user.type(screen.getByLabelText('Add a note'), 'Big bags')

      // When the user presses the notes button to close the panel
      await user.click(button)

      // Then a dialog names the location, and Cancel keeps the draft
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Unsaved note',
      })
      expect(dialog).toHaveTextContent('Your note at My Home is not saved.')
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
      expect(screen.getByLabelText('Add a note')).toHaveValue('Big bags')

      // When the user closes again with a click on the dimmed page, then
      // Discard, the panel closes
      await user.click(screen.getByTestId('notes-backdrop'))
      await user.click(
        within(
          await screen.findByRole('alertdialog', { name: 'Unsaved note' }),
        ).getByRole('button', { name: 'Discard' }),
      )
      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull(),
      )
    })

    it('user is asked before Back leaves a page with an unsaved note in the panel', async () => {
      // Given a cart note being written, the cart opened from Shopping
      const costcoPath = (id: string) => `/shopping/${id}`
      const vendor = await createVendor('Aldi')
      await stockItem('Eggs', [vendor.id])
      const { router } = renderAt(costcoPath(vendor.id), [
        '/shopping',
        costcoPath(vendor.id),
      ])
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole(
          'button',
          { name: 'Notes, empty' },
          APP_LOAD_WAIT,
        ),
      )
      const card = within(screen.getByRole('region', { name: 'Notes' }))
        .getByRole('heading', { name: 'Note for Aldi at My Home' })
        .closest('article') as HTMLElement
      await user.click(within(card).getByRole('button', { name: 'Add a note' }))
      await user.type(screen.getByLabelText('Add a note'), 'Cash only')

      // When the user presses the page's Go back button. (The browser's own
      // Back is checked in E2E: a memory history runs no blocker for it.)
      await user.click(screen.getByRole('button', { name: 'Go back' }))

      // Then the dialog asks, and the page stays
      await screen.findByRole('alertdialog', { name: 'Unsaved note' })
      expect(router.state.location.pathname).toBe(costcoPath(vendor.id))
    })

    // Gap G4 follow-up (owner request 2026-12-13): a location switch is
    // not a route change, so the provider asks the guard itself
    async function openListDraft() {
      await stockItem('Milk')
      renderAt('/shopping')
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole(
          'button',
          { name: 'Notes, empty' },
          APP_LOAD_WAIT,
        ),
      )
      const card = within(screen.getByRole('region', { name: 'Notes' }))
        .getByRole('heading', { name: 'Note for My Home' })
        .closest('article') as HTMLElement
      await user.click(within(card).getByRole('button', { name: 'Add a note' }))
      return user
    }

    // The toolbar copy of the switcher (jsdom renders the mobile layout)
    async function switchTo(
      user: ReturnType<typeof userEvent.setup>,
      name: string,
    ) {
      await user.click(
        within(screen.getByRole('main')).getByRole('button', {
          name: /^Switch location \(current: /,
        }),
      )
      await user.click(await screen.findByRole('menuitem', { name }))
    }

    it('user is asked before a location switch drops an unsaved note in the panel', async () => {
      // Given a location note being written at My Home
      const user = await openListDraft()
      await user.type(screen.getByLabelText('Add a note'), 'Typed at home')

      // When the user switches to Cabin
      await switchTo(user, 'Cabin')

      // Then the dialog names My Home, and Cancel keeps the location and the draft
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Unsaved note',
      })
      expect(dialog).toHaveTextContent('Your note at My Home is not saved.')
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
      expect(screen.getByLabelText('Add a note')).toHaveValue('Typed at home')
      expect(localStorage.getItem('active-location-id:local')).not.toBe(cabinId)
      expect(
        within(screen.getByRole('main')).getByRole('button', {
          name: /^Switch location \(current: My Home/,
        }),
      ).toBeInTheDocument()

      // When the user switches again and presses Discard
      await switchTo(user, 'Cabin')
      await user.click(
        within(
          await screen.findByRole('alertdialog', { name: 'Unsaved note' }),
        ).getByRole('button', { name: 'Discard' }),
      )

      // Then Cabin is active, the panel is closed, and nothing was written
      await waitFor(() =>
        expect(
          within(screen.getByRole('main')).getByRole('button', {
            name: /^Switch location \(current: Cabin/,
          }),
        ).toBeInTheDocument(),
      )
      expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
      expect(await db.locationNotes.toArray()).toEqual([])
    })

    it('user is not asked when switching the location with no change in the editor', async () => {
      // Given an open editor with nothing typed
      const user = await openListDraft()

      // When the user switches to Cabin
      await switchTo(user, 'Cabin')

      // Then Cabin is active with no dialog
      await waitFor(() =>
        expect(
          within(screen.getByRole('main')).getByRole('button', {
            name: /^Switch location \(current: Cabin/,
          }),
        ).toBeInTheDocument(),
      )
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })

    it('user is not asked when closing a panel with no change in the editor', async () => {
      // Given an open editor with nothing typed
      const { user, button } = await openDraft()

      // When the user closes the panel
      await user.click(button)

      // Then it closes with no dialog
      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull(),
      )
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })
  })
})
