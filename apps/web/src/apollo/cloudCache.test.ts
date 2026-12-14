import { gql, type InMemoryCache } from '@apollo/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AllCartsDocument,
  type AllCartsQuery,
  SetCartDescriptionDocument,
  VendorCartDocument,
  type VendorCartQuery,
} from '@/generated/graphql'
import { createCache } from './cloudCache'

// The cart fields that a saved cache from before cart descriptions does not
// have (cart description plan PR 2). The cache is saved on the device and
// restored before the app starts (`apollo/persistence.ts`), so an app update
// reads the rows the OLD app wrote.
//
// What lets each test fail: Apollo gives `null` for the WHOLE query when one
// selected field is missing from one row.

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())

const HOME = 'loc-home'
const COSTCO = 'vendor-costco'
const CART_ID = `${HOME}:${COSTCO}`
const CART_VARS = { vendorId: COSTCO, locationId: HOME }

// The two queries as the app had them before cart descriptions.
const OLD_ALL_CARTS = gql`
  query AllCarts {
    allCarts {
      id
      lastPurchasedAt
    }
  }
`
const OLD_VENDOR_CART = gql`
  query VendorCart($vendorId: ID, $locationId: ID!) {
    vendorCart(vendorId: $vendorId, locationId: $locationId) {
      id
      lastPurchasedAt
    }
  }
`

const OLD_CART = {
  __typename: 'Cart' as const,
  id: CART_ID,
  lastPurchasedAt: '2026-12-01T00:00:00.000Z',
}

const link = (name: string) => ({
  __typename: 'Link' as const,
  url: `https://${name}.example.com/`,
  kind: 'website',
  title: null,
})

/** Save and restore, as `saveCache` and `restoreCache` do. */
function restoredFrom(old: InMemoryCache): InMemoryCache {
  const next = createCache()
  next.restore(JSON.parse(JSON.stringify(old.extract())))
  return next
}

const allCartsIn = (cache: InMemoryCache) =>
  cache.readQuery<AllCartsQuery>({ query: AllCartsDocument })?.allCarts

describe('a saved cache from before cart descriptions', () => {
  it('user offline still sees the carts the old app saved', () => {
    // Given a cache the old app wrote, with no `description` and no `links`
    const old = createCache()
    old.writeQuery({ query: OLD_ALL_CARTS, data: { allCarts: [OLD_CART] } })
    old.writeQuery({
      query: OLD_VENDOR_CART,
      variables: CART_VARS,
      data: { vendorCart: OLD_CART },
    })

    // When the new app restores it and reads its own two queries
    const cache = restoredFrom(old)
    const expected = { ...OLD_CART, description: null, links: [] }

    // Then both give the cart, with no description and no links
    expect(allCartsIn(cache)).toEqual([expected])
    expect(
      cache.readQuery<VendorCartQuery>({
        query: VendorCartDocument,
        variables: CART_VARS,
      })?.vendorCart,
    ).toEqual(expected)
  })

  it('a stored description and links are read as they are', () => {
    const cart = {
      ...OLD_CART,
      description: 'Main street',
      links: [link('map')],
    }
    const cache = createCache()
    cache.writeQuery({ query: AllCartsDocument, data: { allCarts: [cart] } })
    expect(allCartsIn(restoredFrom(cache))).toEqual([cart])
  })
})

describe('the links of a cart after SetCartDescription', () => {
  // Apollo prints its "cache data may be lost" warning only ONCE per field in
  // a test run. So without `merge: false` only the first case below fails; the
  // second fails when it runs alone.
  const warn = vi.spyOn(console, 'warn')
  const error = vi.spyOn(console, 'error')

  beforeEach(() => {
    warn.mockReset()
    error.mockReset()
  })
  afterEach(() => {
    warn.mockReset()
    error.mockReset()
  })

  it.each([
    ['a shorter list', [link('other')]],
    ['an empty list', []],
  ])('%s replaces the stored list, with no Apollo warning', (_name, links) => {
    // Given a cart with two links
    const cache = createCache()
    cache.writeQuery({
      query: AllCartsDocument,
      data: {
        allCarts: [
          {
            ...OLD_CART,
            description: 'Main street',
            links: [link('map'), link('branch')],
          },
        ],
      },
    })
    expect(allCartsIn(cache)?.[0]?.links).toHaveLength(2)

    // When the answer of the write comes in
    cache.write({
      query: SetCartDescriptionDocument,
      dataId: 'ROOT_MUTATION',
      result: {
        setCartDescription: { ...OLD_CART, description: null, links },
      },
      variables: { locationId: HOME, vendorId: COSTCO },
    })

    // Then the cart has the new list, and Apollo printed nothing
    expect(allCartsIn(cache)?.[0]).toEqual({
      ...OLD_CART,
      description: null,
      links,
    })
    expect(warn).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  })
})
