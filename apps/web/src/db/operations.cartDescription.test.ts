import { beforeEach, describe, expect, it } from 'vitest'
import {
  cartIdFor,
  DEFAULT_LOCATION_ID,
  LinksInvalidError,
  TextTooLongError,
} from '@/types'
import { db } from './index'
import {
  bootstrapCarts,
  checkout,
  createVendor,
  setCartDescription,
} from './operations'

// The local writer of a cart's description and links (cart description plan
// task 2.1, design docs/global/notes/2026-12-14-cart-description-design.md 6.1).
//
// What lets each test fail:
// - The cart row of the first test does not exist before the write, so a writer
//   that only updates an existing row fails it.
// - The checkout and bootstrap tests write the description first. A `put` of a
//   bare row in either function would remove it.

const BRANCH = { url: 'https://maps.example.com/branch', kind: 'maps' }

async function clearAll() {
  await Promise.all(db.tables.map((table) => table.clear()))
  await db.locations.put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  })
}

async function storedCart(vendorId: string) {
  return db.shoppingCarts.get(cartIdFor(DEFAULT_LOCATION_ID, vendorId))
}

describe('setCartDescription', () => {
  let vendorId: string

  beforeEach(async () => {
    await clearAll()
    vendorId = (await createVendor('Costco')).id
    // `createVendor` may already have made the cart row: start with none.
    await db.shoppingCarts.clear()
  })

  it('user can save a description and links on a cart that has no row yet', async () => {
    // Given a vendor and no cart row
    expect(await storedCart(vendorId)).toBeUndefined()

    // When the user saves a description and a link
    const saved = await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: '  Branch on 5th Street  ',
      links: [BRANCH],
    })

    // Then the row is created and returned
    expect(saved.id).toBe(cartIdFor(DEFAULT_LOCATION_ID, vendorId))
    expect(saved.description).toBe('Branch on 5th Street')
    expect(saved.links).toEqual([BRANCH])
    expect(await storedCart(vendorId)).toEqual(saved)
  })

  it('user keeps the description and links when a save sends neither', async () => {
    // Given a saved description and link
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'Branch',
      links: [BRANCH],
    })

    // When a save leaves both out, or sends links as null
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {})
    const saved = await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      links: null,
    })

    // Then both are kept
    expect(saved.description).toBe('Branch')
    expect(saved.links).toEqual([BRANCH])
  })

  it('user can clear the description with blank text', async () => {
    // Given a saved description and link
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'Branch',
      links: [BRANCH],
    })

    // When the user saves a blank description
    const saved = await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: '   ',
    })

    // Then the key is gone and the links stay
    expect('description' in saved).toBe(false)
    expect('description' in ((await storedCart(vendorId)) ?? {})).toBe(false)
    expect(saved.links).toEqual([BRANCH])
  })

  it('user can clear the links with an empty list', async () => {
    // Given a saved description and link
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'Branch',
      links: [BRANCH],
    })

    // When the user saves an empty list
    const saved = await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      links: [],
    })

    // Then the links are empty and the description stays
    expect(saved.links).toEqual([])
    expect(saved.description).toBe('Branch')
  })

  it.each([
    ['a blank description', { description: '  ' }],
    ['a null description', { description: null }],
    ['an empty list of links', { links: [] }],
    ['a blank description and no links', { description: '', links: [] }],
    ['nothing', {}],
  ])('a save of %s on a missing cart row writes no row', async (_name, input) => {
    // When there is nothing to store and no cart row
    const saved = await setCartDescription(DEFAULT_LOCATION_ID, vendorId, input)

    // Then the cart comes back with no text, and no row is made (as the server)
    expect(saved.id).toBe(cartIdFor(DEFAULT_LOCATION_ID, vendorId))
    expect(saved.description).toBeUndefined()
    expect(saved.links ?? []).toEqual([])
    expect(await db.shoppingCarts.count()).toBe(0)
  })

  it('a save of only links on a missing cart row makes the row', async () => {
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: '',
      links: [BRANCH],
    })
    expect((await storedCart(vendorId))?.links).toEqual([BRANCH])
  })

  it('user cannot save a description over 1000 characters', async () => {
    // Given a saved description
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'Branch',
    })

    // When the user saves 1001 characters
    const save = setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'a'.repeat(1001),
      links: [BRANCH],
    })

    // Then it is refused and nothing changes, links included
    await expect(save).rejects.toBeInstanceOf(TextTooLongError)
    const stored = await storedCart(vendorId)
    expect(stored?.description).toBe('Branch')
    expect(stored?.links).toBeUndefined()
  })

  it('user cannot save a link that is not https', async () => {
    // When the user saves a broken link with a new description
    const save = setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'New',
      links: [{ url: 'http://maps.example.com', kind: 'maps' }],
    })

    // Then it is refused and no row is written
    await expect(save).rejects.toBeInstanceOf(LinksInvalidError)
    expect(await storedCart(vendorId)).toBeUndefined()
  })

  it('user cannot save a description for a vendor that does not exist', async () => {
    // When the vendor is missing
    const save = setCartDescription(DEFAULT_LOCATION_ID, 'missing', {
      description: 'x',
    })

    // Then it throws and no row is made
    await expect(save).rejects.toThrow(/Vendor not found/)
    expect(await db.shoppingCarts.count()).toBe(0)
  })

  it('the No vendor cart is refused, also when its row exists', async () => {
    // Given the "no vendor" cart row, as the app makes it
    const noVendorCart = { id: cartIdFor(DEFAULT_LOCATION_ID, null) }
    expect(noVendorCart.id).toBe(cartIdFor(DEFAULT_LOCATION_ID, 'no-vendor'))
    await db.shoppingCarts.put(noVendorCart)

    // When a description is saved for it
    const save = setCartDescription(DEFAULT_LOCATION_ID, 'no-vendor', {
      description: 'x',
      links: [BRANCH],
    })

    // Then it is refused and the row has neither field (decision Q1)
    await expect(save).rejects.toThrow(/Vendor not found/)
    expect(await db.shoppingCarts.toArray()).toEqual([noVendorCart])
  })

  it('user keeps the description after checkout', async () => {
    // Given a cart with a description and a link
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'Branch',
      links: [BRANCH],
    })

    // When the cart is checked out
    await checkout(cartIdFor(DEFAULT_LOCATION_ID, vendorId))

    // Then the purchase time is set and the description stays
    const stored = await storedCart(vendorId)
    expect(stored?.lastPurchasedAt).toBeInstanceOf(Date)
    expect(stored?.description).toBe('Branch')
    expect(stored?.links).toEqual([BRANCH])
  })

  it('user keeps the description after the carts are bootstrapped', async () => {
    // Given a cart with a description
    await setCartDescription(DEFAULT_LOCATION_ID, vendorId, {
      description: 'Branch',
    })

    // When the carts of the location are bootstrapped again
    await bootstrapCarts(DEFAULT_LOCATION_ID)

    // Then the description stays
    expect((await storedCart(vendorId))?.description).toBe('Branch')
  })
})
