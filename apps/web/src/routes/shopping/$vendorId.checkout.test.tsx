import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  addToCart,
  createItem,
  createLocation,
  createVendor,
  setCartDescription,
  setLocationNote,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { cartIdFor, DEFAULT_LOCATION_ID } from '@/types'

// What the shopping page sends to `checkout`, and what it does when the server
// answers `CART_CHANGED` (households H3b task B.5).
//
// The page renders from local Dexie data, but `useCheckout` is replaced, so
// the test can read the arguments and make the call fail the way the CLOUD
// server does. The cloud reload of the cart lives in the hook and is tested
// in `hooks/useShoppingCart.test.ts`; this file tests the page's half: the
// rows it sends, and the message it shows.
const mockCheckoutAsync = vi.fn()

vi.mock('@/hooks/useShoppingCart', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/hooks/useShoppingCart')>()
  return {
    ...original,
    useCheckout: () => ({
      mutate: vi.fn(),
      mutateAsync: mockCheckoutAsync,
      isPending: false,
    }),
  }
})

function cartChangedError() {
  return new CombinedGraphQLErrors({
    errors: [{ message: 'refused', extensions: { code: 'CART_CHANGED' } }],
  })
}

describe('Vendor cart page checkout', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.shoppingCarts.clear()
    await db.cartItems.clear()
    await db.vendors.clear()
    await db.locations.clear()
    await db.locationNotes.clear()
    sessionStorage.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    await ensureDefaultLocationRow()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    mockCheckoutAsync.mockReset()
  })

  function renderVendorCart(vendorId: string) {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({
        initialEntries: [`/shopping/${vendorId}`],
      }),
      context: { queryClient },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  async function seedCart(
    vendorName: Parameters<typeof createVendor>[0] = 'Costco',
  ) {
    const vendor = await createVendor(vendorName)
    const base = {
      tagIds: [],
      vendorIds: [vendor.id],
      targetUnit: 'package' as const,
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    }
    const milk = await createItem({ ...base, name: 'Milk' })
    const eggs = await createItem({ ...base, name: 'Eggs' })
    const cartId = cartIdFor(DEFAULT_LOCATION_ID, vendor.id)
    await addToCart(cartId, milk.id, 2)
    // A pinned row: in the cart, not being bought.
    await addToCart(cartId, eggs.id, 0)
    const milkRow = await db.cartItems.where({ itemId: milk.id }).first()
    if (!milkRow) throw new Error('fixture: milk cart row missing')
    return { vendor, cartId, milkRowId: milkRow.id }
  }

  async function confirmCheckout() {
    await screen.findByText(/2 packs/i)
    await userEvent.click(screen.getByRole('button', { name: /done/i }))
    await screen.findByText(/complete shopping trip/i)
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }))
  }

  it('user checking out sends each row being bought, with the amount shown, and no stock total', async () => {
    // Given a cart with Milk at 2 and pinned Eggs
    const { vendor, cartId, milkRowId } = await seedCart()
    mockCheckoutAsync.mockResolvedValue(undefined)
    renderVendorCart(vendor.id)

    // When the user confirms checkout
    await confirmCheckout()

    // Then the page sends the Milk row by its cart row id and the amount it
    // showed. The pinned row is not sent.
    await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
    expect(mockCheckoutAsync.mock.calls[0]?.[0]).toMatchObject({
      cartId,
      items: [{ cartItemId: milkRowId, quantity: 2 }],
    })
  })

  // Data, not text (design 2026-11-25, inventory log layout): the purchase
  // log carries the vendor's id and a name snapshot, and no `note`.
  it('user checking out logs the purchase as data: the vendor id and name, and no note', async () => {
    const { vendor } = await seedCart()
    mockCheckoutAsync.mockResolvedValue(undefined)
    renderVendorCart(vendor.id)

    await confirmCheckout()

    await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
    const args = mockCheckoutAsync.mock.calls[0]?.[0]
    expect(args).toMatchObject({ logKey: 'purchase' })
    // Catalog names (plan task W.6): the whole names map too.
    expect(args.logParams).toEqual({
      vendorId: vendor.id,
      vendorName: 'Costco',
      vendorNames: { en: 'Costco' },
    })
    expect(Object.keys(args)).not.toContain('note')
  })

  // `vendorName` is the name the cart page SHOWED: the name in the app
  // language (catalog names D.3), here "Costco" in an EN app, not the TW
  // mirror 好市多. `vendorNames` holds the whole map.
  it('user checking out at a vendor with two names logs the shown name and the whole map', async () => {
    // Given a TW user's vendor { en: 'Costco', tw: '好市多' }, mirror 好市多
    const { vendor } = await seedCart({
      names: { en: 'Costco', tw: '好市多' },
      name: '好市多',
    })
    expect(vendor.name).toBe('好市多')
    mockCheckoutAsync.mockResolvedValue(undefined)
    renderVendorCart(vendor.id)

    // When the user confirms checkout
    await confirmCheckout()

    // Then the log snapshot has the shown (EN) name and both names
    await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
    expect(mockCheckoutAsync.mock.calls[0]?.[0].logParams).toEqual({
      vendorId: vendor.id,
      vendorName: 'Costco',
      vendorNames: { en: 'Costco', tw: '好市多' },
    })
  })

  it('user checking out the no-vendor cart logs all three vendor keys as null', async () => {
    // Given the no-vendor cart with Milk at 2 (Milk has no vendor)
    const milk = await createItem({
      name: 'Milk',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(cartIdFor(DEFAULT_LOCATION_ID, null), milk.id, 2)
    mockCheckoutAsync.mockResolvedValue(undefined)
    renderVendorCart('no-vendor')

    // When the user confirms checkout
    await confirmCheckout()

    // Then the log has no vendor, and no names map (`null`, not `{}`)
    await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
    expect(mockCheckoutAsync.mock.calls[0]?.[0].logParams).toEqual({
      vendorId: null,
      vendorName: null,
      vendorNames: null,
    })
  })

  it('user whose cart changed sees a message, and the dialog closes so they can check the cart', async () => {
    // Given the server refuses: the cart changed after this screen loaded
    const { vendor } = await seedCart()
    mockCheckoutAsync.mockRejectedValue(cartChangedError())
    const errorToast = vi.spyOn(toast, 'error')
    renderVendorCart(vendor.id)

    // When the user confirms checkout
    await confirmCheckout()

    // Then the page says what happened
    await waitFor(() =>
      expect(errorToast).toHaveBeenCalledWith(
        'This cart changed. Please check and try again.',
      ),
    )
    // And the dialog closes, so the reloaded cart is in view
    await waitFor(() =>
      expect(
        screen.queryByText(/complete shopping trip/i),
      ).not.toBeInTheDocument(),
    )
  })

  it('user sees the general failed-save message, not the cart-changed one, when checkout fails for another reason', async () => {
    // The cart-changed message belongs to CART_CHANGED only. Any other
    // failure keeps the dialog open and shows common.saveFailed (since
    // docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md; before,
    // it showed nothing).
    const { vendor } = await seedCart()
    mockCheckoutAsync.mockRejectedValue(new Error('network down'))
    const errorToast = vi.spyOn(toast, 'error')
    renderVendorCart(vendor.id)

    await confirmCheckout()

    await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
    expect(screen.getByText(/complete shopping trip/i)).toBeInTheDocument()
    await waitFor(() =>
      expect(errorToast).toHaveBeenCalledWith(
        'Could not save the change. Please try again.',
      ),
    )
    expect(errorToast).not.toHaveBeenCalledWith(
      'This cart changed. Please check and try again.',
    )
  })

  // The cart note in the checkout confirm (notes design 10.4, L11; plan
  // task 7.4). The fixture has a note for the SAME vendor at another
  // location, so a page that read the wrong note would show it.
  describe('the cart note', () => {
    async function seedCartWithNote() {
      const seeded = await seedCart()
      const cabin = await createLocation('Cabin')
      await setLocationNote(
        cabin.id,
        { kind: 'vendor', id: seeded.vendor.id },
        'Cabin Costco note',
        null,
      )
      const note = await setLocationNote(
        DEFAULT_LOCATION_ID,
        { kind: 'vendor', id: seeded.vendor.id },
        'Bring the big bags',
        null,
      )
      if (!note) throw new Error('fixture: note missing')
      return { ...seeded, note }
    }

    async function openCheckout() {
      await screen.findByText(/2 packs/i)
      await userEvent.click(screen.getByRole('button', { name: /done/i }))
      await screen.findByText(/complete shopping trip/i)
    }

    it('user sees the cart note with "Clear the note" unchecked, and checkout keeps the note', async () => {
      const { vendor } = await seedCartWithNote()
      mockCheckoutAsync.mockResolvedValue(undefined)
      renderVendorCart(vendor.id)

      await openCheckout()
      const dialog = screen.getByRole('alertdialog')
      expect(
        await within(dialog).findByText('Bring the big bags'),
      ).toBeInTheDocument()
      expect(within(dialog).queryByText('Cabin Costco note')).toBeNull()
      const box = within(dialog).getByRole('checkbox', {
        name: 'Clear the note',
      })
      expect(box).not.toBeChecked()

      await userEvent.click(
        within(dialog).getByRole('button', { name: /confirm/i }),
      )
      await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
      expect(Object.keys(mockCheckoutAsync.mock.calls[0]?.[0])).not.toContain(
        'clearNoteUpdatedAt',
      )
    })

    it('user does not see the cart description in the checkout confirm', async () => {
      // Given a cart with a description
      const { vendor } = await seedCartWithNote()
      await setCartDescription(DEFAULT_LOCATION_ID, vendor.id, {
        description: 'The Neihu branch.',
      })
      renderVendorCart(vendor.id)

      // When the user opens the checkout confirm
      await openCheckout()
      const dialog = screen.getByRole('alertdialog')

      // Then the note shows (something present), and the description does not
      expect(
        await within(dialog).findByText('Bring the big bags'),
      ).toBeInTheDocument()
      expect(within(dialog).queryByText('The Neihu branch.')).toBeNull()
    })

    it('user can clear the cart note at checkout by ticking the box', async () => {
      const { vendor, note } = await seedCartWithNote()
      mockCheckoutAsync.mockResolvedValue(undefined)
      renderVendorCart(vendor.id)

      await openCheckout()
      const dialog = screen.getByRole('alertdialog')
      await userEvent.click(
        await within(dialog).findByRole('checkbox', { name: 'Clear the note' }),
      )
      await userEvent.click(
        within(dialog).getByRole('button', { name: /confirm/i }),
      )

      // Sent with the time of the note the dialog showed
      await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
      expect(mockCheckoutAsync.mock.calls[0]?.[0]).toMatchObject({
        clearNoteUpdatedAt: note.updatedAt,
      })
    })

    it('user sees "Clear the note" untick itself when another person changes the note, and checkout keeps their note', async () => {
      // Given the box ticked for the note the dialog showed
      const { vendor, note } = await seedCartWithNote()
      mockCheckoutAsync.mockResolvedValue(undefined)
      renderVendorCart(vendor.id)
      await openCheckout()
      const dialog = screen.getByRole('alertdialog')
      const box = await within(dialog).findByRole('checkbox', {
        name: 'Clear the note',
      })
      await userEvent.click(box)
      expect(box).toBeChecked()

      // When another person changes the note, and the page reads it again
      await setLocationNote(
        DEFAULT_LOCATION_ID,
        { kind: 'vendor', id: vendor.id },
        'Their new note',
        note.updatedAt,
      )
      await queryClient.invalidateQueries({ queryKey: ['locationNotes'] })

      // Then the dialog shows their note, and the box is not ticked any more
      expect(
        await within(dialog).findByText('Their new note'),
      ).toBeInTheDocument()
      await waitFor(() =>
        expect(
          within(dialog).getByRole('checkbox', { name: 'Clear the note' }),
        ).not.toBeChecked(),
      )

      // And checkout does not clear their note
      await userEvent.click(
        within(dialog).getByRole('button', { name: /confirm/i }),
      )
      await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
      expect(Object.keys(mockCheckoutAsync.mock.calls[0]?.[0])).not.toContain(
        'clearNoteUpdatedAt',
      )
    })

    it('user ticking "Clear the note" sends the time of the note shown when it was ticked', async () => {
      const { vendor, note } = await seedCartWithNote()
      mockCheckoutAsync.mockResolvedValue(undefined)
      renderVendorCart(vendor.id)
      await openCheckout()
      const dialog = screen.getByRole('alertdialog')
      await userEvent.click(
        await within(dialog).findByRole('checkbox', { name: 'Clear the note' }),
      )
      await userEvent.click(
        within(dialog).getByRole('button', { name: /confirm/i }),
      )
      await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
      expect(
        mockCheckoutAsync.mock.calls[0]?.[0].clearNoteUpdatedAt.getTime(),
      ).toBe(note.updatedAt.getTime())
    })

    it('user sees no "Clear the note" when the cart has no note here', async () => {
      const { vendor } = await seedCart()
      // A note for this vendor at ANOTHER location only
      const cabin = await createLocation('Cabin')
      await setLocationNote(
        cabin.id,
        { kind: 'vendor', id: vendor.id },
        'Cabin Costco note',
        null,
      )
      mockCheckoutAsync.mockResolvedValue(undefined)
      renderVendorCart(vendor.id)

      await openCheckout()
      const dialog = screen.getByRole('alertdialog')
      expect(
        within(dialog).getByText(/quantities will be updated/i),
      ).toBeInTheDocument()
      expect(within(dialog).queryByRole('checkbox')).toBeNull()
      await userEvent.click(
        within(dialog).getByRole('button', { name: /confirm/i }),
      )
      await waitFor(() => expect(mockCheckoutAsync).toHaveBeenCalledTimes(1))
      expect(Object.keys(mockCheckoutAsync.mock.calls[0]?.[0])).not.toContain(
        'clearNoteUpdatedAt',
      )
    })
  })
})
