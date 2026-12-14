import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { setCartDescription } from '@/db/operations'
import {
  cartIdFor,
  DEFAULT_LOCATION_ID,
  type Link,
  type ShoppingCart,
  TextTooLongError,
} from '@/types'
import { checkBackupDescriptions } from './descriptionBackup'
import { type ExportPayload, fetchLocalPayload } from './exportData'
import {
  importCloudData,
  importLocalData,
  toShoppingCartInput,
} from './importData'

// The description and links of a cart in a backup (cart description plan task
// 2.4, design 6.4).
//
// What lets each test fail:
// - Costco has a cart at TWO locations with different texts, so a merge that
//   looks up the wrong row gives the wrong text.
// - The rows have no conflict with each other: a cart is never reported as a
//   conflict, so `replace` must still reach a stored cart.

const HOME = DEFAULT_LOCATION_ID
const GARAGE = 'loc-garage'
const COSTCO = 'vendor-costco'
const HOME_CART = cartIdFor(HOME, COSTCO)
const GARAGE_CART = cartIdFor(GARAGE, COSTCO)
const NO_VENDOR_CART = cartIdFor(HOME, null)

const HOME_LINKS: Link[] = [
  { url: 'https://maps.example.com/home', kind: 'website', title: 'Map' },
]
const FILE_LINKS: Link[] = [
  { url: 'https://shop.example.com/', kind: 'online-shop' },
]

const location = (id: string, name: string, order: number) => ({
  id,
  name,
  order,
  isDefault: id === HOME,
  createdAt: new Date(0),
  updatedAt: new Date(0),
})

function payloadOf(overrides: Partial<ExportPayload>): ExportPayload {
  return {
    version: 1,
    exportedAt: '2026-12-15T00:00:00.000Z',
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    cartItems: [],
    shelves: [],
    itemStocks: [],
    locations: [],
    ...overrides,
  }
}

/** A file holding only carts, as JSON gives them. */
const cartFile = (...carts: Array<Record<string, unknown>>) =>
  payloadOf({ shoppingCarts: carts })

/** The GraphQL operation name of a document. */
const opNameOf = (doc: unknown) =>
  (doc as { definitions: Array<{ name?: { value: string } }> }).definitions[0]
    ?.name?.value

const cart = (id: string) => db.shoppingCarts.get(id)

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
  await db.locations.bulkPut([
    location(HOME, 'My Home', 0),
    location(GARAGE, 'Garage', 1),
  ])
  await db.vendors.put({ id: COSTCO, name: 'Costco' } as never)
  await setCartDescription(HOME, COSTCO, {
    description: 'Home branch',
    links: HOME_LINKS,
  })
  await setCartDescription(GARAGE, COSTCO, { description: 'Garage branch' })
  await db.shoppingCarts.put({ id: NO_VENDOR_CART })
})

describe('the local export of carts', () => {
  it('writes description and links on every cart row, null and [] for none', async () => {
    // Given a cart with both, one with only a description, one with neither
    const payload = await fetchLocalPayload()

    // Then every row of the file has both keys
    const rows = payload.shoppingCarts as ShoppingCart[]
    expect(new Map(rows.map((row) => [row.id, row]))).toEqual(
      new Map<string, unknown>([
        [
          HOME_CART,
          { id: HOME_CART, description: 'Home branch', links: HOME_LINKS },
        ],
        [
          GARAGE_CART,
          { id: GARAGE_CART, description: 'Garage branch', links: [] },
        ],
        [NO_VENDOR_CART, { id: NO_VENDOR_CART, description: null, links: [] }],
      ]),
    )
  })
})

describe('the local import of carts', () => {
  for (const strategy of ['clear', 'replace'] as const) {
    it(`user restoring a backup with ${strategy} gets the cart descriptions and links back`, async () => {
      // Given a backup, and a later change of both carts
      const payload = JSON.parse(
        JSON.stringify(await fetchLocalPayload()),
      ) as ExportPayload
      await setCartDescription(HOME, COSTCO, { description: '', links: [] })
      await setCartDescription(GARAGE, COSTCO, {
        description: 'Later text',
        links: FILE_LINKS,
      })

      // When the backup is restored
      await importLocalData(payload, strategy)

      // Then both carts are as they were, the later links gone too
      expect(await cart(HOME_CART)).toEqual({
        id: HOME_CART,
        description: 'Home branch',
        links: HOME_LINKS,
      })
      expect(await cart(GARAGE_CART)).toEqual({
        id: GARAGE_CART,
        description: 'Garage branch',
        links: [],
      })
    })
  }

  it('user restoring an OLD backup with replace keeps the stored descriptions and links', async () => {
    // Given a file from before cart descriptions: no such keys
    const file = cartFile(
      { id: HOME_CART, lastPurchasedAt: '2026-03-01T10:00:00.000Z' },
      { id: GARAGE_CART },
    )

    // When it is restored
    await importLocalData(file, 'replace')

    // Then each cart keeps its own text, and the date of the file is stored
    expect(await cart(HOME_CART)).toEqual({
      id: HOME_CART,
      lastPurchasedAt: new Date('2026-03-01T10:00:00.000Z'),
      description: 'Home branch',
      links: HOME_LINKS,
    })
    expect((await cart(GARAGE_CART))?.description).toBe('Garage branch')
  })

  it('a row with only one of the two keys keeps the stored other one', async () => {
    // Given a row with links and no description key
    await importLocalData(
      cartFile({ id: HOME_CART, links: FILE_LINKS }),
      'replace',
    )
    // Then only the links change
    expect(await cart(HOME_CART)).toEqual({
      id: HOME_CART,
      description: 'Home branch',
      links: FILE_LINKS,
    })

    // Given a row with a description and no links key
    await importLocalData(
      cartFile({ id: HOME_CART, description: 'New text' }),
      'replace',
    )
    // Then only the description changes
    expect(await cart(HOME_CART)).toEqual({
      id: HOME_CART,
      description: 'New text',
      links: FILE_LINKS,
    })
  })

  it('description null and links [] clear the stored values on replace', async () => {
    await importLocalData(
      cartFile({ id: HOME_CART, description: null, links: [] }),
      'replace',
    )
    expect(await cart(HOME_CART)).toEqual({ id: HOME_CART, links: [] })
  })

  it('skip keeps the text of a stored cart and writes the text of a new cart', async () => {
    // Given a file that names a stored cart and a cart of a new vendor
    const newCart = cartIdFor(HOME, 'vendor-new')
    await importLocalData(
      cartFile(
        { id: HOME_CART, description: 'From the file', links: FILE_LINKS },
        { id: newCart, description: 'New branch', links: FILE_LINKS },
      ),
      'skip',
    )

    // Then the stored cart is unchanged, as `bulkCreateShoppingCarts` does
    expect(await cart(HOME_CART)).toEqual({
      id: HOME_CART,
      description: 'Home branch',
      links: HOME_LINKS,
    })
    expect(await cart(newCart)).toEqual({
      id: newCart,
      description: 'New branch',
      links: FILE_LINKS,
    })
  })

  it('a cart named twice in the file keeps the text of the row that has one, on replace', async () => {
    // Given a file that names the cart twice: first with neither key, then
    // with both. The later row is the one that is stored.
    await importLocalData(
      cartFile(
        { id: HOME_CART },
        { id: HOME_CART, description: 'From the file', links: FILE_LINKS },
      ),
      'replace',
    )

    // Then the stored text does not go over the text of the file
    expect(await cart(HOME_CART)).toEqual({
      id: HOME_CART,
      description: 'From the file',
      links: FILE_LINKS,
    })
  })

  it('a cart named twice in the file keeps its stored text on skip', async () => {
    await importLocalData(
      cartFile(
        { id: HOME_CART },
        { id: HOME_CART, description: 'From the file', links: FILE_LINKS },
      ),
      'skip',
    )
    expect(await cart(HOME_CART)).toEqual({
      id: HOME_CART,
      description: 'Home branch',
      links: HOME_LINKS,
    })
  })

  it('a cart whose location id changes on import keeps the text stored under the NEW id', async () => {
    // Given an old cloud file: its Home becomes the local 'My Home'
    const file = payloadOf({
      locations: [
        { id: 'cloud_home', name: 'Home', order: 0 },
        { id: GARAGE, name: 'Garage', order: 1 },
      ],
      shoppingCarts: [
        { id: cartIdFor('cloud_home', COSTCO) },
        { id: GARAGE_CART },
      ],
    })

    // When it is restored over the stored data
    await importLocalData(file, 'replace', { homeLocationId: 'cloud_home' })

    // Then the cart at My Home keeps its text, and no cart has the cloud id
    expect((await cart(HOME_CART))?.description).toBe('Home branch')
    expect((await cart(HOME_CART))?.links).toEqual(HOME_LINKS)
    expect((await cart(GARAGE_CART))?.description).toBe('Garage branch')
    expect(await cart(cartIdFor('cloud_home', COSTCO))).toBeUndefined()
  })

  it('a broken link is dropped and the cart is imported', async () => {
    await importLocalData(
      cartFile({
        id: HOME_CART,
        description: '  Two\r\nlines ',
        links: [
          { url: 'http://x.example.com/', kind: 'website' },
          ...FILE_LINKS,
        ],
      }),
      'replace',
    )
    expect(await cart(HOME_CART)).toEqual({
      id: HOME_CART,
      description: 'Two\nlines',
      links: FILE_LINKS,
    })
  })

  it('the No vendor cart never gets a description or links', async () => {
    for (const strategy of ['skip', 'replace', 'clear'] as const) {
      // Given a file with a text on the No vendor cart, too long on purpose
      await importLocalData(
        cartFile({
          id: NO_VENDOR_CART,
          description: 'x'.repeat(1001),
          links: FILE_LINKS,
        }),
        strategy,
      )
      // Then the file is imported, and the cart has neither field
      expect(await cart(NO_VENDOR_CART)).toEqual({ id: NO_VENDOR_CART })
    }
  })

  it('a cart description over 1000 refuses the file, and nothing is written', async () => {
    const file = payloadOf({
      vendors: [{ id: 'v-new', name: 'New' }],
      shoppingCarts: [{ id: HOME_CART, description: 'x'.repeat(1001) }],
    })
    await expect(importLocalData(file, 'clear')).rejects.toBeInstanceOf(
      TextTooLongError,
    )
    expect(await db.vendors.get('v-new')).toBeUndefined()
    expect((await cart(HOME_CART))?.description).toBe('Home branch')
  })
})

describe('checkBackupDescriptions — carts', () => {
  const long = 'x'.repeat(1001)

  it('reads a file with no list of carts', () => {
    const { shoppingCarts: _carts, ...file } = payloadOf({})
    expect(() => checkBackupDescriptions(file as ExportPayload)).not.toThrow()
  })

  it('reads an old cart id with no location: a vendor id is checked, no-vendor is not', () => {
    expect(() =>
      checkBackupDescriptions(cartFile({ id: COSTCO, description: long })),
    ).toThrow(TextTooLongError)
    expect(() =>
      checkBackupDescriptions(cartFile({ id: 'no-vendor', description: long })),
    ).not.toThrow()
  })
})

describe('toShoppingCartInput — description and links', () => {
  it('sends only the keys the row has', () => {
    expect(toShoppingCartInput({ id: HOME_CART })).toEqual({ id: HOME_CART })
    expect(Object.keys(toShoppingCartInput({ id: HOME_CART }))).toEqual(['id'])
  })

  it('sends null and [] so the server clears', () => {
    expect(
      toShoppingCartInput({ id: HOME_CART, description: null, links: [] }),
    ).toEqual({ id: HOME_CART, description: null, links: [] })
  })

  it('drops a broken link and the server-only link fields', () => {
    expect(
      toShoppingCartInput({
        id: HOME_CART,
        description: 'Home branch',
        links: [
          { __typename: 'Link', ...FILE_LINKS[0], title: null },
          { __typename: 'Link', url: 'ftp://x', kind: 'website', title: null },
        ],
      }),
    ).toEqual({
      id: HOME_CART,
      description: 'Home branch',
      links: FILE_LINKS,
    })
  })

  it('sends neither field for the No vendor cart', () => {
    expect(
      toShoppingCartInput({
        id: NO_VENDOR_CART,
        description: 'text',
        links: FILE_LINKS,
      }),
    ).toEqual({ id: NO_VENDOR_CART })
  })
})

describe('the cloud import of carts', () => {
  const CLOUD_CART = cartIdFor('cloud-home', COSTCO)

  function makeClient() {
    return {
      mutate: vi.fn().mockResolvedValue({}),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          allCarts: [{ id: CLOUD_CART }],
          allCartItems: [],
          shelves: [],
          locations: [{ id: 'cloud-home', name: 'Home', order: 0 }],
          importCheck: {
            anotherHousehold: false,
            blockedLocationIds: [],
            renameBlockedLocationIds: [],
            missingLocationIds: [],
            missingItemIds: [],
            blockedRows: {
              inventoryLogs: [],
              itemStocks: [],
              carts: [],
              cartItems: [],
            },
          },
        },
      }),
    }
  }

  const cartsSentBy = (
    client: ReturnType<typeof makeClient>,
    operation: string,
  ) =>
    client.mutate.mock.calls
      .filter(([options]) => opNameOf(options.mutation) === operation)
      .flatMap(([options]) => options.variables.carts as unknown[])

  it('replace sends every cart to the mutation that overwrites, with only the keys of the file', async () => {
    // Given a file with a new cart row, and an OLD row of a cart the cloud has
    const client = makeClient()
    const garageCart = cartIdFor('cloud-garage', COSTCO)

    // When it is imported with replace
    await importCloudData(
      cartFile(
        { id: CLOUD_CART },
        { id: garageCart, description: 'Garage branch', links: FILE_LINKS },
      ),
      'replace',
      client as never,
      {},
    )

    // Then `bulkCreateShoppingCarts`, which skips a stored cart, gets none.
    // The old row has no text keys, so the server keeps the stored text.
    expect(cartsSentBy(client, 'BulkUpsertShoppingCarts')).toEqual([
      { id: CLOUD_CART },
      { id: garageCart, description: 'Garage branch', links: FILE_LINKS },
    ])
    expect(cartsSentBy(client, 'BulkCreateShoppingCarts')).toEqual([])
  })

  it('skip sends every cart to the mutation that keeps a stored cart', async () => {
    const client = makeClient()
    const row = { id: CLOUD_CART, description: 'From file', links: FILE_LINKS }
    await importCloudData(cartFile(row), 'skip', client as never, {})
    expect(cartsSentBy(client, 'BulkCreateShoppingCarts')).toEqual([row])
    expect(cartsSentBy(client, 'BulkUpsertShoppingCarts')).toEqual([])
  })

  it('a cart description over 1000 refuses the file before the first request', async () => {
    const client = makeClient()
    await expect(
      importCloudData(
        cartFile({ id: CLOUD_CART, description: 'x'.repeat(1001) }),
        'replace',
        client as never,
        {},
      ),
    ).rejects.toBeInstanceOf(TextTooLongError)
    expect(client.mutate).not.toHaveBeenCalled()
    expect(client.query).not.toHaveBeenCalled()
  })
})
