import { useApolloClient } from '@apollo/client/react'
import { MockedProvider } from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { type ReactNode, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  AllCartsDocument,
  SetCartDescriptionDocument,
  useVendorCartQuery,
  VendorCartDocument,
} from '@/generated/graphql'
import { cartIdFor, LinksInvalidError, TextTooLongError } from '@/types'
import { useCartsOfVendor, useSetCartDescription } from './useShoppingCart'

// The cart description hooks in CLOUD mode (cart description plan task 2.2).
// Real Apollo through `MockedProvider`; `src/test/setup.ts` stubs the generated
// hooks, so this file puts the real modules back (`hooks/CLAUDE.md`).
//
// What lets each test fail:
// - Costco has carts at TWO locations and Aldi has one. A read that ignored the
//   vendor, or kept one location, returns the wrong rows.
// - The server's `description: null` must reach the web as no description.
// - `AllCarts` and `VendorCart` are counted. A write that skipped either
//   refetch leaves its count unchanged.

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const HOME = 'loc-home'
const GARAGE = 'loc-garage'
const COSTCO = 'vendor-costco'
const ALDI = 'vendor-aldi'

const wireCart = (
  locationId: string,
  vendorId: string | null,
  description: string | null = null,
) => ({
  __typename: 'Cart' as const,
  id: cartIdFor(locationId, vendorId),
  lastPurchasedAt: null,
  description,
  links: [] as {
    __typename: 'Link'
    url: string
    kind: string | null
    title: string | null
  }[],
})

const SERVER_CARTS = [
  wireCart(HOME, COSTCO),
  {
    ...wireCart(GARAGE, COSTCO, 'Garage branch'),
    links: [
      {
        __typename: 'Link' as const,
        url: 'https://maps.example.com/garage',
        kind: null,
        title: 'Garage door',
      },
    ],
  },
  wireCart(HOME, ALDI),
  wireCart(HOME, null),
]

const refusal = (reason: string, extra: Record<string, unknown> = {}) => ({
  errors: [
    {
      message: 'refused',
      extensions: { code: 'BAD_USER_INPUT', reason, ...extra },
    },
  ],
})

let writeAnswer: 'ok' | 'tooLong' | 'badLink' = 'ok'
let allCartsAnswer: 'ok' | 'fails' = 'ok'
let allCartsReads = 0
let vendorCartReads = 0
let seedCache: ((cache: ReturnType<typeof createCache>) => unknown) | null =
  null
let sharedCache: ReturnType<typeof createCache> | null = null
let lastWriteVars: Record<string, unknown> | undefined

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const [cache] = useState(() => {
    const fresh = createCache()
    seedCache?.(fresh)
    return fresh
  })
  return (
    <QueryClientProvider client={queryClient}>
      <MockedProvider
        cache={cache}
        mocks={[
          {
            request: { query: AllCartsDocument },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: () => {
              allCartsReads++
              if (allCartsAnswer === 'fails' && allCartsReads > 1) {
                return { errors: [{ message: 'The server is not reachable.' }] }
              }
              return { data: { allCarts: SERVER_CARTS } }
            },
          },
          {
            request: {
              query: VendorCartDocument,
              variables: { vendorId: COSTCO, locationId: HOME },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: () => {
              vendorCartReads++
              return { data: { vendorCart: SERVER_CARTS[0] } }
            },
          },
          {
            request: {
              query: SetCartDescriptionDocument,
              variables: (vars: Record<string, unknown>) => {
                lastWriteVars = vars
                return true
              },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: () => {
              if (writeAnswer === 'tooLong') return refusal('TEXT_TOO_LONG')
              if (writeAnswer === 'badLink') {
                return refusal('LINK_URL_INVALID', { index: 1 })
              }
              return {
                data: {
                  setCartDescription: wireCart(HOME, COSTCO, 'Main street'),
                },
              }
            },
          },
        ]}
      >
        {children}
      </MockedProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  writeAnswer = 'ok'
  allCartsAnswer = 'ok'
  allCartsReads = 0
  vendorCartReads = 0
  lastWriteVars = undefined
  seedCache = null
})

afterEach(() => {
  localStorage.removeItem('data-mode')
})

describe('useCartsOfVendor (cloud)', () => {
  it('user sees one cart per location for the vendor, and no other cart', async () => {
    const { result } = renderHook(() => useCartsOfVendor(COSTCO), { wrapper })

    await waitFor(() => expect(result.current.data).toHaveLength(2))
    expect(result.current.data.map((c) => c.id).sort()).toEqual(
      [cartIdFor(HOME, COSTCO), cartIdFor(GARAGE, COSTCO)].sort(),
    )
    // The server's `description: null` is no description; text stays text
    const home = result.current.data.find(
      (c) => c.id === cartIdFor(HOME, COSTCO),
    )
    expect(home).not.toHaveProperty('description')
    expect(
      result.current.data.find((c) => c.id === cartIdFor(GARAGE, COSTCO))
        ?.description,
    ).toBe('Garage branch')
    // The link loses `__typename` and `kind: null`, so it can be sent back
    expect(
      result.current.data.find((c) => c.id === cartIdFor(GARAGE, COSTCO))
        ?.links,
    ).toEqual([
      { url: 'https://maps.example.com/garage', title: 'Garage door' },
    ])
  })

  it('reads nothing without a vendor id', () => {
    const { result } = renderHook(() => useCartsOfVendor(undefined), {
      wrapper,
    })
    expect(result.current.data).toEqual([])
    expect(result.current.isLoading).toBe(false)
    expect(allCartsReads).toBe(0)
  })
})

describe('useCartsOfVendor: the answer flag (cloud)', () => {
  const seed = (cache: ReturnType<typeof createCache>) =>
    cache.writeQuery({
      query: AllCartsDocument,
      data: { allCarts: [wireCart(GARAGE, COSTCO)] },
    })

  it('is waiting while only saved rows show, though isLoading is false', async () => {
    // Given saved rows with no description (an app update)
    seedCache = seed
    const { result } = renderHook(() => useCartsOfVendor(COSTCO), { wrapper })

    // Then the rows show at once, and the flag says the server is not heard
    expect(result.current.data).toHaveLength(1)
    expect(result.current.isLoading).toBe(false)
    expect(result.current.answer).toBe('waiting')

    // And it is answered together with the server's rows
    await waitFor(() => expect(result.current.answer).toBe('answered'))
    expect(result.current.data).toHaveLength(2)
  })

  it('stays answered during and after a refetch that fails', async () => {
    const seen: string[] = []
    const { result } = renderHook(
      () => {
        const carts = useCartsOfVendor(COSTCO)
        seen.push(carts.answer)
        return { carts, client: useApolloClient() }
      },
      { wrapper },
    )
    await waitFor(() => expect(result.current.carts.answer).toBe('answered'))
    allCartsAnswer = 'fails'
    seen.length = 0

    // When a live update reads the carts again and that read fails
    await act(async () => {
      await result.current.client
        .refetchQueries({ include: ['AllCarts'] })
        .catch(() => {})
    })

    // Then Edit does not go away: the flag never left `answered`
    expect(allCartsReads).toBe(2)
    expect(seen.length).toBeGreaterThan(0)
    expect(new Set(seen)).toEqual(new Set(['answered']))
  })

  it('is failed when the first read failed, also with saved rows', async () => {
    seedCache = seed
    allCartsReads = 1
    allCartsAnswer = 'fails'
    const { result } = renderHook(() => useCartsOfVendor(COSTCO), { wrapper })

    await waitFor(() => expect(result.current.answer).toBe('failed'))
    expect(result.current.data).toHaveLength(1)
    expect(result.current.isError).toBe(false)
  })

  it('stays failed when another answer writes one cart, and is answered after a read that works', async () => {
    // Given saved rows for two locations, and a first read that failed
    seedCache = (cache) => {
      sharedCache = cache
      cache.writeQuery({
        query: AllCartsDocument,
        data: {
          allCarts: [wireCart(HOME, COSTCO), wireCart(GARAGE, COSTCO)],
        },
      })
    }
    allCartsReads = 1
    allCartsAnswer = 'fails'
    const { result } = renderHook(
      () => ({ carts: useCartsOfVendor(COSTCO), client: useApolloClient() }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.carts.answer).toBe('failed'))

    // When another answer (the cart page's) writes the Home cart
    act(() => {
      sharedCache?.writeQuery({
        query: VendorCartDocument,
        variables: { vendorId: COSTCO, locationId: HOME },
        data: { vendorCart: wireCart(HOME, COSTCO, 'Main street') },
      })
    })

    // Then the new text shows, but the Garage cart is still the saved one
    await waitFor(() =>
      expect(result.current.carts.data[0]?.description).toBe('Main street'),
    )
    expect(result.current.carts.data[1]).not.toHaveProperty('description')
    expect(result.current.carts.answer).toBe('failed')

    // When a later read of the carts works
    allCartsAnswer = 'ok'
    await act(async () => {
      await result.current.client.refetchQueries({ include: ['AllCarts'] })
    })

    // Then the server has answered, and the Garage text shows
    await waitFor(() => expect(result.current.carts.answer).toBe('answered'))
    expect(result.current.carts.data[1]?.description).toBe('Garage branch')
  })
})

describe('useSetCartDescription (cloud)', () => {
  const mount = () =>
    renderHook(
      () => ({
        write: useSetCartDescription(),
        carts: useCartsOfVendor(COSTCO),
        // The cart page's own read, so `VendorCart` is mounted and counted
        cartPage: useVendorCartQuery({
          variables: { vendorId: COSTCO, locationId: HOME },
        }),
      }),
      { wrapper },
    )

  it('user can save a branch; the cart and the list of carts are read again', async () => {
    // Given both reads are mounted and have loaded once
    const { result } = mount()
    await waitFor(() => expect(result.current.carts.data).toHaveLength(2))
    await waitFor(() => expect(vendorCartReads).toBe(1))

    // When the description and a link are saved
    const saved = await act(() =>
      result.current.write.mutateAsync({
        locationId: HOME,
        vendorId: COSTCO,
        description: 'Main street',
        links: [{ url: 'https://maps.example.com/b', kind: 'maps' }],
      }),
    )

    // Then the variables are exact, the saved cart comes back
    expect(lastWriteVars).toEqual({
      locationId: HOME,
      vendorId: COSTCO,
      description: 'Main street',
      links: [{ url: 'https://maps.example.com/b', kind: 'maps' }],
    })
    expect(saved?.description).toBe('Main street')
    // And both reads ran again before the call resolved
    expect(allCartsReads).toBe(2)
    expect(vendorCartReads).toBe(2)
  })

  it('a write that names no description or links sends neither, so the server keeps them', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.carts.data).toHaveLength(2))

    await act(async () => {
      await result.current.write.mutateAsync({
        locationId: HOME,
        vendorId: COSTCO,
      })
    })

    expect(lastWriteVars).toEqual({ locationId: HOME, vendorId: COSTCO })
  })

  it('a blank description is sent as null, and an empty list clears the links', async () => {
    const { result } = mount()
    await waitFor(() => expect(result.current.carts.data).toHaveLength(2))

    await act(async () => {
      await result.current.write.mutateAsync({
        locationId: HOME,
        vendorId: COSTCO,
        description: undefined,
        links: [],
      })
    })

    expect(lastWriteVars).toEqual({
      locationId: HOME,
      vendorId: COSTCO,
      description: null,
      links: [],
    })
  })

  it('a text that is too long is refused with TextTooLongError and nothing is read again', async () => {
    const { result } = mount()
    await waitFor(() => expect(vendorCartReads).toBe(1))
    writeAnswer = 'tooLong'

    const error = await act(() =>
      result.current.write
        .mutateAsync({
          locationId: HOME,
          vendorId: COSTCO,
          description: 'x',
        })
        .catch((e: unknown) => e),
    )

    expect(error).toBeInstanceOf(TextTooLongError)
    expect(allCartsReads).toBe(1)
    expect(vendorCartReads).toBe(1)
  })

  it('a broken link is refused with LinksInvalidError, with the reason and the position', async () => {
    const { result } = mount()
    await waitFor(() => expect(vendorCartReads).toBe(1))
    writeAnswer = 'badLink'

    const error = await act(() =>
      result.current.write
        .mutateAsync({
          locationId: HOME,
          vendorId: COSTCO,
          links: [{ url: 'https://a.example.com' }, { url: 'nope' }],
        })
        .catch((e: unknown) => e),
    )

    expect(error).toBeInstanceOf(LinksInvalidError)
    expect((error as LinksInvalidError).reason).toBe('LINK_URL_INVALID')
    expect((error as LinksInvalidError).index).toBe(1)
  })

  it('a failed read after the write does not reject a write the server saved', async () => {
    // Given the list of carts was read once, and the next read fails
    const { result } = mount()
    await waitFor(() => expect(result.current.carts.data).toHaveLength(2))
    allCartsAnswer = 'fails'

    // When the write is made
    const saved = await act(() =>
      result.current.write.mutateAsync({
        locationId: HOME,
        vendorId: COSTCO,
        description: 'Main street',
      }),
    )

    // Then it resolves with the saved cart
    expect(saved?.description).toBe('Main street')
  })
})
