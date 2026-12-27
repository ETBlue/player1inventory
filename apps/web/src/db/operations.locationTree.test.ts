import { beforeEach, describe, expect, it } from 'vitest'
import { LOCAL_LOCATION_DEPTH_KEY } from '@/lib/locationDepth'
import { cartIdFor, DEFAULT_LOCATION_ID, noteTargetKey } from '@/types'
import { db } from './index'
import {
  checkout,
  consumeRecipesBatch,
  createLocation,
  deleteLocation,
  getLocations,
  LocationNotInTreeError,
  LocationTreeError,
  moveLocation,
  updateLocation,
} from './operations'

// The local tree operations (sub-locations plan PR W1a, task W1a.3; design
// 2.3 and 2.4). Fixture (plan, *Fixtures*): the tree House › Go bag › Power,
// a second top location Car with its own stock of the same item, and the
// local default "My Home".
//
// | id | parent | stock of `water` | note | cart |
// |---|---|---|---|---|
// | local (My Home) | – | – | – | – |
// | house | – | 1 | yes | yes |
// | bag | house | 2 | yes | yes |
// | power | bag | 3 | yes | yes |
// | car | – | 4 | yes | yes |

const NOW = new Date('2026-12-26T00:00:00.000Z')
const HOME = DEFAULT_LOCATION_ID

function locationRow(
  id: string,
  name: string,
  order: number,
  parentId?: string,
) {
  return {
    id,
    name,
    order,
    isDefault: id === HOME,
    ...(parentId ? { parentId } : {}),
    createdAt: NOW,
    updatedAt: NOW,
  }
}

async function seedTree() {
  await Promise.all(db.tables.map((table) => table.clear()))
  localStorage.removeItem(LOCAL_LOCATION_DEPTH_KEY)
  await db.locations.bulkPut([
    locationRow(HOME, 'My Home', 0),
    locationRow('house', 'House', 1),
    locationRow('bag', 'Go bag', 2, 'house'),
    locationRow('power', 'Power', 3, 'bag'),
    locationRow('car', 'Car', 4),
  ])
  for (const [index, locationId] of [
    'house',
    'bag',
    'power',
    'car',
  ].entries()) {
    await db.itemStocks.add({
      id: `stock-${locationId}`,
      itemId: 'water',
      locationId,
      packedQuantity: index + 1,
      unpackedQuantity: 0,
      targetQuantity: 0,
      refillThreshold: 0,
      isActive: true,
      createdAt: NOW,
      updatedAt: NOW,
    })
    await db.inventoryLogs.add({
      id: `log-${locationId}`,
      itemId: 'water',
      locationId,
      delta: 1,
      quantity: 1,
      occurredAt: NOW,
      createdAt: NOW,
    })
    const cartId = cartIdFor(locationId, 'v1')
    await db.shoppingCarts.add({ id: cartId })
    await db.cartItems.add({
      id: `cart-item-${locationId}`,
      cartId,
      itemId: 'water',
      quantity: 1,
    })
    await db.locationNotes.add({
      id: `note-${locationId}`,
      locationId,
      targetKey: noteTargetKey({ kind: 'location' }),
      text: `note at ${locationId}`,
      updatedAt: NOW,
    })
  }
}

async function parentOf(id: string) {
  return (await db.locations.get(id))?.parentId ?? null
}

async function stockedAt() {
  return (await db.itemStocks.toArray()).map((s) => s.locationId).sort()
}

async function notedAt() {
  return (await db.locationNotes.toArray()).map((n) => n.locationId).sort()
}

async function cartsAt() {
  return (await db.shoppingCarts.toArray()).map((c) => c.id).sort()
}

describe('local location tree', () => {
  beforeEach(seedTree)

  describe('createLocation inside a parent', () => {
    it('user can add a location inside another location', async () => {
      // Given the tree House › Go bag
      // When the user adds "Mini bag" inside Go bag
      const mini = await createLocation('Mini bag', { parentId: 'bag' })

      // Then it is stored with Go bag as its parent, after every other row
      expect(await parentOf(mini.id)).toBe('bag')
      expect(mini.order).toBe(5)
    })

    it('a top location has no parentId key', async () => {
      // When the user adds a location with no parent
      const office = await createLocation('Office')

      // Then the row has no parentId at all (a top location)
      const row = await db.locations.get(office.id)
      expect(row && 'parentId' in row).toBe(false)
    })

    it('refuses a parent that is too deep for the depth setting', async () => {
      // Given the depth setting is 2 (Power is at level 2)
      localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, '2')

      // When the user adds a location inside Power, Then it is refused
      await expect(
        createLocation('Pouch', { parentId: 'power' }),
      ).rejects.toMatchObject({ reason: 'LOCATION_TREE_TOO_DEEP' })
      expect((await getLocations()).map((l) => l.name)).not.toContain('Pouch')
    })

    it('refuses a parent that does not exist', async () => {
      await expect(
        createLocation('Pouch', { parentId: 'gone' }),
      ).rejects.toBeInstanceOf(LocationTreeError)
    })
  })

  describe('moveLocation', () => {
    it('user can move a location with everything inside it to another tree', async () => {
      // When the user moves Go bag (with Power inside) into Car
      await moveLocation('bag', 'car')

      // Then Go bag is in Car, and Power stays in Go bag with its stock
      expect(await parentOf('bag')).toBe('car')
      expect(await parentOf('power')).toBe('bag')
      expect(await stockedAt()).toEqual(['bag', 'car', 'house', 'power'])
    })

    it('user can make a sub-location a top location', async () => {
      // When the user moves Power to the top level
      await moveLocation('power', null)

      // Then Power has no parent key, and Go bag keeps its parent
      const row = await db.locations.get('power')
      expect(row && 'parentId' in row && row.parentId !== undefined).toBe(false)
      expect(await parentOf('bag')).toBe('house')
    })

    it('refuses a move into the location itself or a row inside it', async () => {
      await expect(moveLocation('house', 'power')).rejects.toMatchObject({
        reason: 'LOCATION_CYCLE',
      })
      await expect(moveLocation('bag', 'bag')).rejects.toMatchObject({
        reason: 'LOCATION_CYCLE',
      })
      expect(await parentOf('house')).toBeNull()
    })

    it('refuses a move that makes the tree too deep', async () => {
      // Given the depth setting is 2: Go bag has one level under it
      localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, '2')

      // When Go bag would go inside Power's sibling level (inside Car › X)
      const x = await createLocation('X', { parentId: 'car' })

      // Then the move is refused: level(X) + 1 + height(Go bag) = 3 > 2
      await expect(moveLocation('bag', x.id)).rejects.toMatchObject({
        reason: 'LOCATION_TREE_TOO_DEEP',
      })
      expect(await parentOf('bag')).toBe('house')
    })

    it('"My Home" cannot move inside another location (N11)', async () => {
      await expect(moveLocation(HOME, 'car')).rejects.toMatchObject({
        reason: 'DEFAULT_LOCATION_STAYS_TOP',
      })
      expect(await parentOf(HOME)).toBeNull()
    })

    it('"My Home" may hold sub-locations', async () => {
      await moveLocation('car', HOME)
      expect(await parentOf('car')).toBe(HOME)
    })
  })

  describe('deleteLocation with sub-locations', () => {
    it('user can delete a location and its sub-locations move up one level', async () => {
      // When the user deletes Go bag and keeps what is inside
      await deleteLocation('bag')

      // Then Power moves up into House; only Go bag's data is gone
      expect(await db.locations.get('bag')).toBeUndefined()
      expect(await parentOf('power')).toBe('house')
      expect(await stockedAt()).toEqual(['car', 'house', 'power'])
      expect(await notedAt()).toEqual(['car', 'house', 'power'])
    })

    it('deleting a top location makes its sub-locations top locations', async () => {
      await deleteLocation('house')

      expect(await parentOf('bag')).toBeNull()
      expect(await parentOf('power')).toBe('bag')
      expect(await stockedAt()).toEqual(['bag', 'car', 'power'])
    })

    it('user can delete a location with its sub-locations and all their data', async () => {
      // When the user deletes House with everything inside it
      await deleteLocation('house', { withSubLocations: true })

      // Then House, Go bag and Power go with their stock, logs, carts and
      // notes; Car keeps all of its own
      const ids = (await getLocations()).map((l) => l.id)
      expect(ids).toEqual([HOME, 'car'])
      expect(await stockedAt()).toEqual(['car'])
      expect(await notedAt()).toEqual(['car'])
      expect(await cartsAt()).toEqual([cartIdFor('car', 'v1')])
      expect(
        (await db.inventoryLogs.toArray()).map((l) => l.locationId),
      ).toEqual(['car'])
      expect((await db.cartItems.toArray()).map((c) => c.id)).toEqual([
        'cart-item-car',
      ])
    })

    it('"My Home" still cannot be deleted, also when it holds sub-locations', async () => {
      await moveLocation('car', HOME)
      await expect(
        deleteLocation(HOME, { withSubLocations: true }),
      ).rejects.toThrow()
      expect(await db.locations.get('car')).toBeDefined()
    })
  })

  it('updateLocation does not write parentId (only the tree operations do)', async () => {
    await updateLocation('power', { name: 'Power bank', parentId: 'car' })
    expect(await parentOf('power')).toBe('bag')
    expect((await db.locations.get('power'))?.name).toBe('Power bank')
  })
})

// Sub-locations plan PR W2b (design 4.4, Q55 and N6): on the total view a
// checkout line and a cook line may name a place in the tree.
describe('local checkout and cook to a place in the tree', () => {
  beforeEach(async () => {
    await seedTree()
    await db.items.add({
      id: 'water',
      name: 'water',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  const packedAt = async (locationId: string) =>
    (
      await db.itemStocks
        .where('[itemId+locationId]')
        .equals(['water', locationId])
        .first()
    )?.packedQuantity

  it("user's checkout puts a line's new stock in the place it names", async () => {
    // Given House's cart holds 1 water, and the line names Power
    // When the cart is checked out
    await checkout(
      cartIdFor('house', 'v1'),
      {},
      { placeOf: { 'cart-item-house': 'power' } },
    )

    // Then Power's stock grew by 1 (3 → 4), and House's did not (1)
    expect(await packedAt('power')).toBe(4)
    expect(await packedAt('house')).toBe(1)
    // And the log row is at Power
    const logs = await db.inventoryLogs.where('locationId').equals('power')
    expect(await logs.count()).toBe(2)
  })

  it('a checkout line with no place goes to the cart location, as before', async () => {
    await checkout(cartIdFor('house', 'v1'))
    expect(await packedAt('house')).toBe(2)
    expect(await packedAt('power')).toBe(3)
  })

  it('a checkout refuses a place in another tree and writes nothing', async () => {
    await expect(
      checkout(
        cartIdFor('house', 'v1'),
        {},
        { placeOf: { 'cart-item-house': 'car' } },
      ),
    ).rejects.toBeInstanceOf(LocationNotInTreeError)
    expect(await packedAt('car')).toBe(4)
    expect(await packedAt('house')).toBe(1)
    expect(await db.cartItems.get('cart-item-house')).toBeDefined()
  })

  it("user's cook takes an item from the place each line names", async () => {
    // Given House 1 and Go bag 2; the cook takes 1 at House and 1 at Go bag
    await consumeRecipesBatch({
      occurredAt: NOW,
      locationId: 'house',
      recipeIds: [],
      items: [
        {
          itemId: 'water',
          packedQuantity: 0,
          unpackedQuantity: 0,
          delta: -1,
          quantity: 0,
        },
        {
          itemId: 'water',
          packedQuantity: 1,
          unpackedQuantity: 0,
          delta: -1,
          quantity: 1,
          locationId: 'bag',
        },
      ],
    })
    // Then each place has its own new number, and Car is untouched
    expect(await packedAt('house')).toBe(0)
    expect(await packedAt('bag')).toBe(1)
    expect(await packedAt('car')).toBe(4)
  })

  it('a cook refuses a place in another tree and writes nothing', async () => {
    await expect(
      consumeRecipesBatch({
        occurredAt: NOW,
        locationId: 'house',
        recipeIds: [],
        items: [
          {
            itemId: 'water',
            packedQuantity: 0,
            unpackedQuantity: 0,
            delta: -1,
            quantity: 0,
          },
          {
            itemId: 'water',
            packedQuantity: 0,
            unpackedQuantity: 0,
            delta: -1,
            quantity: 0,
            locationId: 'car',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(LocationNotInTreeError)
    expect(await packedAt('house')).toBe(1)
    expect(await packedAt('car')).toBe(4)
  })
})
