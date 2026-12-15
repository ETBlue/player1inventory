import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { createVendor, setLocationNote } from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The vendor Notes tab (notes descriptions plan PR A, task A.2): the third
// tab of the vendor page, the vendor's note at every location.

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
  return router
}

const tabRow = () =>
  screen.findByRole(
    'navigation',
    { name: /Vendor sections|供應商分頁/ },
    APP_LOAD_WAIT,
  )

describe('vendor Notes tab', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
      db.shoppingCarts.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it.each([
    '',
    '/items',
    '/notes',
  ])('user sees the Notes tab link on the vendor page tab "%s"', async (tab) => {
    const vendor = await createVendor('Costco')
    renderAt(`/settings/household/vendors/${vendor.id}${tab}`)

    const row = await tabRow()
    expect(
      within(row)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Info', 'Items', 'Notes'])
    expect(within(row).getByRole('link', { name: 'Notes' })).toHaveAttribute(
      'href',
      `/settings/household/vendors/${vendor.id}/notes`,
    )
  })

  it("user sees the vendor's note under a heading with the vendor's name", async () => {
    // Given a note for this vendor and one for another vendor
    const vendor = await createVendor('iHerb')
    const other = await createVendor('Costco')
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: vendor.id },
      'Order the big bottle.',
      null,
    )
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: other.id },
      'Costco text',
      null,
    )

    // When the Notes tab opens
    renderAt(`/settings/household/vendors/${vendor.id}/notes`)

    // Then this vendor's note shows, with the vendor name as stored
    const card = await screen.findByRole(
      'article',
      { name: /Note for iHerb at/ },
      APP_LOAD_WAIT,
    )
    expect(within(card).getByText('Order the big bottle.')).toBeInTheDocument()
    expect(screen.queryByText('Costco text')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Notes for iHerb' }),
    ).toBeInTheDocument()
  })

  it('user sees the Notes tab and the vendor name in TW', async () => {
    // Given the app in TW, and a vendor with a TW name
    await i18n.changeLanguage('tw')
    const vendor = await createVendor({ en: 'Costco', tw: '好市多' })
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: vendor.id },
      '帶大袋子',
      null,
    )

    renderAt(`/settings/household/vendors/${vendor.id}/notes`)

    // Then the tab and the heading use the TW texts and the TW name
    const row = await tabRow()
    expect(within(row).getByRole('link', { name: '便條' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      await screen.findByRole('heading', { level: 2, name: '好市多的便條' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('帶大袋子')).toBeInTheDocument()
  })

  // Gap G4 of the notes descriptions design: an unsaved draft asks first
  describe('an unsaved note draft', () => {
    const unsavedDialog = () =>
      screen.queryByRole('alertdialog', { name: 'Unsaved note' })

    async function openEditor(vendorId: string, entries?: string[]) {
      const router = renderAt(
        `/settings/household/vendors/${vendorId}/notes`,
        entries,
      )
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole(
          'button',
          { name: 'Add a note' },
          APP_LOAD_WAIT,
        ),
      )
      return { router, user, field: screen.getByLabelText('Add a note') }
    }

    it('user is asked before a tab click drops an unsaved note, and Cancel keeps it', async () => {
      // Given a note being written for this vendor at My Home
      const vendor = await createVendor('Costco')
      const { router, user, field } = await openEditor(vendor.id)
      await user.type(field, 'Bring the big bag')

      // When the user clicks the Items tab
      const row = await tabRow()
      await user.click(within(row).getByRole('link', { name: 'Items' }))

      // Then a dialog names the location and asks first
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Unsaved note',
      })
      expect(dialog).toHaveTextContent(
        'Your note at My Home is not saved. If you leave, it is lost.',
      )
      // It offers no Save: each note has its own
      expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull()

      // When the user presses Cancel
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

      // Then the page stays, with the draft
      await waitFor(() => expect(unsavedDialog()).toBeNull())
      expect(router.state.location.pathname).toBe(
        `/settings/household/vendors/${vendor.id}/notes`,
      )
      expect(screen.getByLabelText('Add a note')).toHaveValue(
        'Bring the big bag',
      )
    })

    it('user can discard an unsaved note and leave with the Back button', async () => {
      // Given a note being written, opened from the vendor list
      const vendor = await createVendor('Costco')
      const { router, user, field } = await openEditor(vendor.id, [
        '/settings/household/vendors',
        `/settings/household/vendors/${vendor.id}/notes`,
      ])
      await user.type(field, 'Bring the big bag')

      // When the user presses Back, then Discard
      await user.click(
        screen.getByRole('button', { name: /^(back|go back)$/i }),
      )
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Unsaved note',
      })
      await user.click(within(dialog).getByRole('button', { name: 'Discard' }))

      // Then the page leaves to the vendor list
      await waitFor(() =>
        expect(router.state.location.pathname).toBe(
          '/settings/household/vendors',
        ),
      )
      expect(unsavedDialog()).toBeNull()
    })

    it('user is asked once, not twice, after discarding an Info edit first', async () => {
      // Given an Info edit that the user discarded to open the Notes tab
      const vendor = await createVendor('Costco')
      renderAt(`/settings/household/vendors/${vendor.id}`)
      const user = userEvent.setup()
      const name = await screen.findByLabelText(/^name$/i, {}, APP_LOAD_WAIT)
      await user.type(name, ' Wholesale')
      const row = await tabRow()
      await user.click(within(row).getByRole('link', { name: 'Notes' }))
      await user.click(
        within(
          await screen.findByRole('alertdialog', { name: 'Unsaved changes' }),
        ).getByRole('button', { name: 'Discard' }),
      )

      // And a note draft on the Notes tab
      await user.click(
        await screen.findByRole(
          'button',
          { name: 'Add a note' },
          APP_LOAD_WAIT,
        ),
      )
      await user.type(screen.getByLabelText('Add a note'), 'Bring the bag')

      // When the user clicks the Items tab
      await user.click(
        within(await tabRow()).getByRole('link', { name: 'Items' }),
      )

      // Then only the note dialog shows (the Info form's edit is gone)
      await screen.findByRole('alertdialog', { name: 'Unsaved note' })
      expect(
        screen.queryByRole('alertdialog', { name: 'Unsaved changes' }),
      ).toBeNull()
    })

    it('user is asked before a tab click drops an unsaved vendor description', async () => {
      // Given a description being written for this vendor at My Home
      const vendor = await createVendor('Costco')
      const router = renderAt(`/settings/household/vendors/${vendor.id}/notes`)
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole(
          'button',
          { name: 'Add a description of Costco at My Home' },
          APP_LOAD_WAIT,
        ),
      )
      await user.type(screen.getByLabelText('Description'), 'Park on level 2')

      // When the user clicks the Items tab
      await user.click(
        within(await tabRow()).getByRole('link', { name: 'Items' }),
      )

      // Then the dialog asks first, and Cancel keeps the draft
      const dialog = await screen.findByRole('alertdialog', {
        name: 'Unsaved changes',
      })
      expect(dialog).toHaveTextContent(
        'Your changes at My Home are not saved. If you leave, they are lost.',
      )
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
      expect(router.state.location.pathname).toBe(
        `/settings/household/vendors/${vendor.id}/notes`,
      )
      expect(screen.getByLabelText('Description')).toHaveValue(
        'Park on level 2',
      )
    })

    it('user with an unsaved note and an unsaved description is told about changes', async () => {
      // Given both drafts at My Home
      const vendor = await createVendor('Costco')
      const { user, field } = await openEditor(vendor.id)
      await user.type(field, 'Bring the big bag')
      await user.click(
        screen.getByRole('button', {
          name: 'Add a description of Costco at My Home',
        }),
      )
      await user.type(screen.getByLabelText('Description'), 'Park on level 2')

      // When the user clicks the Items tab
      await user.click(
        within(await tabRow()).getByRole('link', { name: 'Items' }),
      )

      // Then the dialog does not speak of a note only, and names My Home once
      expect(
        await screen.findByRole('alertdialog', { name: 'Unsaved changes' }),
      ).toHaveTextContent(
        'Your changes at My Home are not saved. If you leave, they are lost.',
      )
    })

    it('user is not asked after saving the note', async () => {
      // Given a note typed and saved
      const vendor = await createVendor('Costco')
      const { router, user, field } = await openEditor(vendor.id)
      await user.type(field, 'Bring the big bag')
      await user.click(screen.getByRole('button', { name: 'Save' }))
      await screen.findByText('Bring the big bag', { selector: 'p' })

      // When the user clicks the Items tab
      await user.click(
        within(await tabRow()).getByRole('link', { name: 'Items' }),
      )

      // Then the page leaves with no dialog
      await waitFor(() =>
        expect(router.state.location.pathname).toBe(
          `/settings/household/vendors/${vendor.id}/items`,
        ),
      )
      expect(unsavedDialog()).toBeNull()
    })

    it('user is not asked when the draft has no change', async () => {
      // Given an open editor with nothing typed, and no saved note
      const vendor = await createVendor('Costco')
      const { router, user } = await openEditor(vendor.id)

      // When the user clicks the Items tab
      const row = await tabRow()
      await user.click(within(row).getByRole('link', { name: 'Items' }))

      // Then the page leaves at once, with no dialog
      await waitFor(() =>
        expect(router.state.location.pathname).toBe(
          `/settings/household/vendors/${vendor.id}/items`,
        ),
      )
      expect(unsavedDialog()).toBeNull()
    })

    it('user is not asked when the draft is back to the saved text', async () => {
      // Given a saved note, and an edit typed and then removed
      const vendor = await createVendor('Costco')
      await setLocationNote(
        DEFAULT_LOCATION_ID,
        { kind: 'vendor', id: vendor.id },
        'Big bag',
        null,
      )
      const router = renderAt(`/settings/household/vendors/${vendor.id}/notes`)
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole('button', { name: 'Edit note' }, APP_LOAD_WAIT),
      )
      const field = screen.getByLabelText('Edit note')
      await user.type(field, '!')
      await user.type(field, '{Backspace}')

      // When the user clicks the Items tab
      await user.click(
        within(await tabRow()).getByRole('link', { name: 'Items' }),
      )

      // Then the page leaves with no dialog
      await waitFor(() =>
        expect(router.state.location.pathname).toBe(
          `/settings/household/vendors/${vendor.id}/items`,
        ),
      )
      expect(unsavedDialog()).toBeNull()
    })

    it('user sees the unsaved note dialog in TW, naming the location', async () => {
      await i18n.changeLanguage('tw')
      const vendor = await createVendor('Costco')
      renderAt(`/settings/household/vendors/${vendor.id}/notes`)
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole('button', { name: '新增便條' }, APP_LOAD_WAIT),
      )
      await user.type(screen.getByLabelText('新增便條'), '帶袋子')
      await user.click(
        within(await tabRow()).getByRole('link', { name: '品項' }),
      )

      const dialog = await screen.findByRole('alertdialog', {
        name: '便條還沒存檔',
      })
      expect(dialog).toHaveTextContent(
        '您在My Home寫的便條還沒存檔。離開的話，寫的內容會不見。',
      )
    })
  })
})
