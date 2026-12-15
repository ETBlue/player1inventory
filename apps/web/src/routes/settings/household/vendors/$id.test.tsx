import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createVendor } from '@/db/operations'
import * as useVendorsModule from '@/hooks/useVendors'
import { routeTree } from '@/routeTree.gen'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import type { Vendor } from '@/types'

// The argument `useUpdateVendor`'s `mutate`/`mutateAsync` take in both
// branches (hooks/useVendors.ts:147 and :162).
type UpdateVendorArgs = { id: string; updates: Partial<Omit<Vendor, 'id'>> }

describe('Vendor Detail - Info Tab', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.vendors.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    // Clear sessionStorage (used by useAppNavigation)
    sessionStorage.clear()
  })

  const renderInfoTab = (vendorId: string) => {
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/vendors/${vendorId}`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can see the vendor name in the heading', async () => {
    // Given a vendor exists
    const vendor = await createVendor('Costco')

    renderInfoTab(vendor.id)

    // Then the vendor name is shown as the page heading
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Costco' }),
      ).toBeInTheDocument()
    })
  })

  it('user can edit the vendor name and save', async () => {
    // Given a vendor exists
    const vendor = await createVendor('Costco')

    renderInfoTab(vendor.id)
    const user = userEvent.setup()

    // When user clears the name field and types a new name
    await waitFor(() => {
      expect(screen.getByLabelText('Name')).toBeInTheDocument()
    })
    const nameInput = screen.getByLabelText('Name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Costco Wholesale')

    // When user clicks Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the vendor name is updated in the database
    await waitFor(async () => {
      const updated = await db.vendors.get(vendor.id)
      expect(updated?.name).toBe('Costco Wholesale')
    })
  })

  it('save button is disabled when name has not changed', async () => {
    // Given a vendor exists
    const vendor = await createVendor('Costco')

    renderInfoTab(vendor.id)

    // Then the Save button is disabled when form is clean
    await waitFor(() => {
      const save = screen.getByRole('button', { name: /save/i })
      // Off, and not only because the save is still running
      expect(save.querySelector('.animate-spin')).toBeNull()
      expect(save).toBeDisabled()
    })
  })

  it('user can navigate back with back button when navigation history exists', async () => {
    const user = userEvent.setup()

    // Given a vendor
    const vendor = await createVendor('Test Vendor')

    // And navigation history exists (user came from vendors list page)
    // Note: Include only the previous page, the current page will be added by useAppNavigation
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/settings/household/vendors']),
    )

    renderInfoTab(vendor.id)

    await waitFor(() => {
      expect(screen.getByText('Test Vendor')).toBeInTheDocument()
    })

    // When user clicks back button (now a button, not a link)
    const backButton = screen.getByRole('button', { name: /back/i })
    await user.click(backButton)

    // Then navigates back to previous page (vendors list)
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /vendors/i }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /new vendor/i }),
      ).toBeInTheDocument()
    })
  })

  // Issue #540: Save is in the top bar (design guide, *Save in the top
  // bar*), and the page stays after it. Before, Save was at the end of the
  // form and went back to the list.
  it('user can save the vendor with Save in the top bar and stays on the page', async () => {
    const user = userEvent.setup()

    // Given a vendor, opened from the vendors list
    const vendor = await createVendor('Test Vendor')
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/settings/household/vendors']),
    )
    renderInfoTab(vendor.id)
    const nameInput = await screen.findByLabelText(/^name$/i)

    // Then the one Save is in the top bar (row 1), and off
    const saveButton = screen.getByRole('button', { name: /save/i })
    expect(saveButton.closest('[data-toolbar-row="row1"]')).not.toBeNull()
    expect(saveButton).toBeDisabled()

    // When the user changes the name and presses Save
    await user.clear(nameInput)
    await user.type(nameInput, 'Updated Vendor')
    expect(saveButton).toBeEnabled()
    await user.click(saveButton)

    // Then the vendor is saved, the page stays, and Save is off again
    await waitFor(async () => {
      expect((await db.vendors.get(vendor.id))?.name).toBe('Updated Vendor')
    })
    await waitFor(() => {
      const save = screen.getByRole('button', { name: /save/i })
      // Off, and not only because the save is still running
      expect(save.querySelector('.animate-spin')).toBeNull()
      expect(save).toBeDisabled()
    })
    expect(screen.getByLabelText(/^name$/i)).toHaveValue('Updated Vendor')
    expect(
      screen.queryByRole('button', { name: /new vendor/i }),
    ).not.toBeInTheDocument()
  })

  describe('cloud mode — a save whose vendor list is not read again', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('user is not navigated back when mutateAsync never resolves (broken cloud mode regression guard)', async () => {
      // Given: mutateAsync fires but never resolves (broken cloud mode)
      // The cloud branch of `useUpdateVendor` (hooks/useVendors.ts:145)
      // returns `mutate`, `mutateAsync` and `isPending`. Returning that whole
      // shape needs no cast. `vendors/$id/index.tsx:47` reads `mutateAsync`
      // and `:50` reads `isPending`; `mutate` is never called here.
      vi.spyOn(useVendorsModule, 'useUpdateVendor').mockReturnValue({
        mutate: vi.fn(async (_args: UpdateVendorArgs) => {}),
        // never resolves
        mutateAsync: vi.fn(
          (_args: UpdateVendorArgs) => new Promise<undefined>(() => {}),
        ),
        isPending: false,
      })

      const vendor = await createVendor('Test Vendor')
      sessionStorage.setItem(
        'app-navigation-history',
        JSON.stringify(['/settings/household/vendors']),
      )

      renderInfoTab(vendor.id)
      const user = userEvent.setup()

      await waitFor(() =>
        expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument(),
      )
      await user.clear(screen.getByLabelText(/^name$/i))
      await user.type(screen.getByLabelText(/^name$/i), 'New Name')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then navigation does NOT happen (goBack() inside onSuccess was never called)
      expect(
        screen.queryByRole('heading', { name: /vendors/i }),
      ).not.toBeInTheDocument()
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    it('user cannot press Cancel, Discard or Save in the unsaved changes dialog while its Save runs', async () => {
      // Given a save that never settles
      vi.spyOn(useVendorsModule, 'useUpdateVendor').mockReturnValue({
        mutate: vi.fn(async (_args: UpdateVendorArgs) => {}),
        mutateAsync: vi.fn(
          (_args: UpdateVendorArgs) => new Promise<undefined>(() => {}),
        ),
        isPending: false,
      })
      const vendor = await createVendor('Test Vendor')
      renderInfoTab(vendor.id)
      const user = userEvent.setup()
      const nameInput = await screen.findByLabelText(/^name$/i)
      await user.clear(nameInput)
      await user.type(nameInput, 'New Name')

      // When the user opens the unsaved changes dialog and presses its Save
      const itemsTab = screen
        .getAllByRole('link')
        .find((link) => link.getAttribute('href')?.includes('/items'))
      if (!itemsTab) throw new Error('Items tab not found')
      await user.click(itemsTab)
      const dialog = await screen.findByRole('alertdialog')
      await user.click(within(dialog).getByRole('button', { name: 'Save' }))

      // Then all three buttons of the dialog are disabled, and the name
      // field behind it is read only (one lock for the form and the dialog)
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toBeDisabled()
      expect(
        within(dialog).getByRole('button', { name: 'Discard' }),
      ).toBeDisabled()
      expect(
        within(dialog).getByRole('button', { name: 'Save' }),
      ).toBeDisabled()
      expect(screen.getByLabelText(/^name$/i)).toHaveAttribute('readonly')
    })

    it('user sees Save off after a save, before the vendor list is read again', async () => {
      // Given: mutateAsync resolves but writes nothing, so the vendor list
      // (and the form's `vendor` prop) still holds the old name. Before
      // issue #540 the form compared with that prop, which nobody saw
      // because Save went back.
      vi.spyOn(useVendorsModule, 'useUpdateVendor').mockReturnValue({
        mutate: vi.fn(async (_args: UpdateVendorArgs) => {}),
        mutateAsync: vi.fn(async (_args: UpdateVendorArgs) => undefined),
        isPending: false,
      })
      const vendor = await createVendor('Test Vendor')
      renderInfoTab(vendor.id)
      const user = userEvent.setup()
      const nameInput = await screen.findByLabelText(/^name$/i)

      // When the user changes the name and presses Save
      await user.clear(nameInput)
      await user.type(nameInput, 'New Name')
      await user.click(screen.getByRole('button', { name: /save/i }))

      // Then the page stays with the new name, and Save is off
      await waitFor(() => {
        const save = screen.getByRole('button', { name: /save/i })
        // Off, and not only because the save is still running
        expect(save.querySelector('.animate-spin')).toBeNull()
        expect(save).toBeDisabled()
      })
      expect(screen.getByLabelText(/^name$/i)).toHaveValue('New Name')
    })
  })

  it('user does not see discard dialog after discarding and returning to Info tab', async () => {
    const user = userEvent.setup()

    // Given a vendor
    const vendor = await createVendor('Test Vendor')

    renderInfoTab(vendor.id)

    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })

    // When user edits name
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Changed Name')

    // And navigates to Items tab and discards
    const itemsTab = screen
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.includes('/items'))
    if (!itemsTab) throw new Error('Items tab not found')
    await user.click(itemsTab)

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /unsaved changes/i }),
      ).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /discard/i }))

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /toggle filters/i }),
      ).toBeInTheDocument()
    })

    // And navigates back to Info tab
    const infoTab = screen
      .getAllByRole('link')
      .find(
        (link) =>
          link.getAttribute('href') ===
            `/settings/household/vendors/${vendor.id}` &&
          link.querySelector('svg')?.classList.contains('lucide-info'),
      )
    if (!infoTab) throw new Error('Info tab not found')
    await user.click(infoTab)

    // Then no discard dialog appears
    await waitFor(() => {
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    })
    expect(
      screen.queryByRole('heading', { name: /unsaved changes/i }),
    ).not.toBeInTheDocument()

    // And name input shows original value
    expect(screen.getByLabelText(/^name$/i)).toHaveValue('Test Vendor')
  })
})

// A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
// Before the fix the page chained `.then(goBack)` with no catch: a failed write
// was an unhandled rejection and nothing on screen said so.
describe('Vendor Detail - a failed save', () => {
  let queryClient: QueryClient
  let rejections: ReturnType<typeof watchUnhandledRejections>

  beforeEach(async () => {
    await db.vendors.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.clear()
    rejections = watchUnhandledRejections()
  })

  afterEach(() => {
    rejections.stop()
    vi.restoreAllMocks()
  })

  it('user sees a message when saving the name fails, and the name is kept', async () => {
    // Given a vendor, and a database that refuses the write
    const vendor = await createVendor('Costco')
    vi.spyOn(db.vendors, 'update').mockRejectedValueOnce(new Error('disk full'))
    const history = createMemoryHistory({
      initialEntries: [`/settings/household/vendors/${vendor.id}`],
    })
    const router = createRouter({ routeTree, history })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    const user = userEvent.setup()

    // When the user renames it and saves
    const nameInput = await screen.findByLabelText('Name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Costco Wholesale')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then a message says the change was not saved
    expect(
      await screen.findByText('Could not save the change. Please try again.'),
    ).toBeInTheDocument()
    // And the page stays, with the typed name and Save enabled again
    expect(router.state.location.pathname).toBe(
      `/settings/household/vendors/${vendor.id}`,
    )
    expect(screen.getByLabelText('Name')).toHaveValue('Costco Wholesale')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /save/i })).toBeEnabled(),
    )
    expect((await db.vendors.get(vendor.id))?.name).toBe('Costco')
    await rejections.settle()
    expect(rejections.list).toEqual([])
  })
})
