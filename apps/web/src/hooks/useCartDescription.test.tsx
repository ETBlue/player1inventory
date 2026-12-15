import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createVendor } from '@/db/operations'
import {
  cartIdFor,
  DEFAULT_LOCATION_ID,
  LinksInvalidError,
  TextTooLongError,
} from '@/types'
import { useCartsOfVendor, useSetCartDescription } from './useShoppingCart'

// The cart description hooks in LOCAL mode (cart description plan task 2.2).
// The real hooks run on the real fake-indexeddb database.
//
// What lets each test fail:
// - The vendor has carts at TWO locations, and a second vendor has one at the
//   first location. A read that ignored the vendor, or took only one location,
//   returns the wrong number of rows.
// - The write test mounts the read FIRST. If the write did not invalidate the
//   cart query keys, the mounted read would keep the old rows.

const OTHER_LOCATION = 'loc-garage'
const BRANCH = { url: 'https://maps.example.com/branch', kind: 'maps' }

let costco: string
let aldi: string

function wrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
  costco = (await createVendor('Costco')).id
  aldi = (await createVendor('Aldi')).id
  await db.shoppingCarts.clear()
  await db.shoppingCarts.bulkPut([
    { id: cartIdFor(DEFAULT_LOCATION_ID, costco) },
    { id: cartIdFor(OTHER_LOCATION, costco), description: 'Garage branch' },
    { id: cartIdFor(DEFAULT_LOCATION_ID, aldi) },
    { id: cartIdFor(DEFAULT_LOCATION_ID, null) },
  ])
})

describe('useCartsOfVendor (local)', () => {
  it('user sees one cart per location for the vendor, and no other cart', async () => {
    // When the carts of Costco are read
    const { result } = renderHook(() => useCartsOfVendor(costco), {
      wrapper: wrapper(),
    })

    // Then there are its two carts, not Aldi's and not the no-vendor cart
    await waitFor(() => expect(result.current.data).toHaveLength(2))
    expect(result.current.data.map((c) => c.id).sort()).toEqual(
      [
        cartIdFor(DEFAULT_LOCATION_ID, costco),
        cartIdFor(OTHER_LOCATION, costco),
      ].sort(),
    )
    expect(
      result.current.data.find(
        (c) => c.id === cartIdFor(OTHER_LOCATION, costco),
      )?.description,
    ).toBe('Garage branch')
  })

  it('reads nothing without a vendor id', () => {
    const { result } = renderHook(() => useCartsOfVendor(undefined), {
      wrapper: wrapper(),
    })
    expect(result.current.data).toEqual([])
    expect(result.current.isLoading).toBe(false)
    expect(result.current.answer).toBe('waiting')
  })

  it('answer is waiting until Dexie answered, then answered', async () => {
    const { result } = renderHook(() => useCartsOfVendor(costco), {
      wrapper: wrapper(),
    })
    expect(result.current.answer).toBe('waiting')
    await waitFor(() => expect(result.current.answer).toBe('answered'))
    expect(result.current.data).toHaveLength(2)
  })

  it('answer is failed when the read failed', async () => {
    vi.spyOn(db.shoppingCarts, 'toArray').mockRejectedValue(new Error('no'))
    const { result } = renderHook(() => useCartsOfVendor(costco), {
      wrapper: wrapper(),
    })
    await waitFor(() => expect(result.current.answer).toBe('failed'))
    vi.restoreAllMocks()
  })
})

describe('useSetCartDescription (local)', () => {
  it('user can save a branch; the mounted read shows it', async () => {
    // Given the carts of Costco are on screen
    const { result } = renderHook(
      () => ({
        carts: useCartsOfVendor(costco),
        write: useSetCartDescription(),
      }),
      { wrapper: wrapper() },
    )
    await waitFor(() => expect(result.current.carts.data).toHaveLength(2))

    // When the description and a link are saved at the first location
    const saved = await act(() =>
      result.current.write.mutateAsync({
        locationId: DEFAULT_LOCATION_ID,
        vendorId: costco,
        description: 'Main street branch',
        links: [BRANCH],
      }),
    )

    // Then the saved row comes back, and the read shows it
    expect(saved?.description).toBe('Main street branch')
    await waitFor(() =>
      expect(
        result.current.carts.data.find(
          (c) => c.id === cartIdFor(DEFAULT_LOCATION_ID, costco),
        )?.description,
      ).toBe('Main street branch'),
    )
    expect(
      (await db.shoppingCarts.get(cartIdFor(DEFAULT_LOCATION_ID, costco)))
        ?.links,
    ).toEqual([BRANCH])
  })

  it('a named but empty description clears the stored one', async () => {
    // Given the Garage cart has a description
    const { result } = renderHook(() => useSetCartDescription(), {
      wrapper: wrapper(),
    })

    // When the form saves it with the description left empty
    await act(() =>
      result.current.mutateAsync({
        locationId: OTHER_LOCATION,
        vendorId: costco,
        description: undefined,
      }),
    )

    // Then it is gone
    expect(
      (await db.shoppingCarts.get(cartIdFor(OTHER_LOCATION, costco)))
        ?.description,
    ).toBeUndefined()
  })

  it('a description over 1000 code points is refused with TextTooLongError and nothing is written', async () => {
    const { result } = renderHook(() => useSetCartDescription(), {
      wrapper: wrapper(),
    })

    const error = await act(() =>
      result.current
        .mutateAsync({
          locationId: DEFAULT_LOCATION_ID,
          vendorId: costco,
          description: 'a'.repeat(1001),
        })
        .catch((e: unknown) => e),
    )

    expect(error).toBeInstanceOf(TextTooLongError)
    expect(
      (await db.shoppingCarts.get(cartIdFor(DEFAULT_LOCATION_ID, costco)))
        ?.description,
    ).toBeUndefined()
  })

  it('a broken link is refused with LinksInvalidError', async () => {
    const { result } = renderHook(() => useSetCartDescription(), {
      wrapper: wrapper(),
    })

    const error = await act(() =>
      result.current
        .mutateAsync({
          locationId: DEFAULT_LOCATION_ID,
          vendorId: costco,
          links: [{ url: 'not a url' }],
        })
        .catch((e: unknown) => e),
    )

    expect(error).toBeInstanceOf(LinksInvalidError)
  })
})
