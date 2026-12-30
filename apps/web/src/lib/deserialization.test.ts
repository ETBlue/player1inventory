import { describe, expect, it } from 'vitest'
import {
  deserializeCart,
  deserializeItem,
  deserializeItemStock,
  deserializeLocation,
  deserializeRecipe,
  deserializeShelf,
  deserializeTag,
  deserializeTagType,
  deserializeVendor,
} from './deserialization'

describe('descriptions from GraphQL and backups (notes plan PR 5)', () => {
  const ITEM = {
    id: 'i1',
    name: 'Milk',
    tagIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
  }

  it('user sees an item description, and no note key', () => {
    const item = deserializeItem({
      ...ITEM,
      description: 'Whole milk',
      note: 'Whole milk',
    })
    expect(item.description).toBe('Whole milk')
    expect(Object.keys(item)).not.toContain('note')
  })

  it('user sees an old backup item note as its description (T8)', () => {
    expect(deserializeItem({ ...ITEM, note: 'old note' }).description).toBe(
      'old note',
    )
  })

  it('a stored description wins over an old note', () => {
    const item = deserializeItem({
      ...ITEM,
      description: 'new',
      note: 'old',
    })
    expect(item.description).toBe('new')
  })

  it('a null description becomes no key, on every row', () => {
    const rows = [
      deserializeItem({ ...ITEM, description: null, note: null }),
      deserializeVendor({ id: 'v', name: 'V', description: null }),
      deserializeRecipe({ id: 'r', name: 'R', items: [], description: null }),
      deserializeShelf({
        id: 's',
        name: 'S',
        type: 'selection',
        order: 0,
        description: null,
      }),
      deserializeTag({ id: 't', name: 'T', typeId: 'tt', description: null }),
      deserializeTagType({
        id: 'tt',
        name: 'TT',
        color: 'blue',
        description: null,
      }),
      deserializeLocation({ id: 'l', name: 'L', order: 0, description: null }),
    ]
    for (const row of rows) {
      expect(Object.keys(row)).not.toContain('description')
    }
  })

  it('every row keeps its description text', () => {
    expect(
      deserializeVendor({ id: 'v', name: 'V', description: 'Bulk' })
        .description,
    ).toBe('Bulk')
    expect(
      deserializeLocation({ id: 'l', name: 'L', order: 0, description: 'Up' })
        .description,
    ).toBe('Up')
  })
})

describe('deserializeItem', () => {
  it('converts ISO date strings to Date objects', () => {
    const raw = {
      id: '1',
      name: 'Milk',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }
    const result = deserializeItem(raw)
    expect(result.createdAt).toBeInstanceOf(Date)
    expect(result.updatedAt).toBeInstanceOf(Date)
    expect(result.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'))
  })

  it('passes through expirationMode string as-is', () => {
    const raw = {
      id: '1',
      name: 'Milk',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      expirationMode: 'days from purchase',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }
    const result = deserializeItem(raw)
    expect(result.expirationMode).toBe('days from purchase')
  })
})

describe('deserializeVendor', () => {
  it('converts createdAt ISO string to Date (local-backup shape)', () => {
    // Given a vendor as a *local* backup carries it — IndexedDB stores a
    // createdAt, and export serializes it as ISO 8601. The cloud never sends
    // this field at all; see the next test for that shape.
    const raw = {
      id: '1',
      name: 'Costco',
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    const result = deserializeVendor(raw)
    expect(result.createdAt).toBeInstanceOf(Date)
    expect(result.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'))
  })

  it('falls back to epoch for the cloud wire shape, which has no createdAt', () => {
    // Given a vendor exactly as GetVendors returns it — `Vendor { id, name }`
    // in vendor.graphql, with no createdAt in the SDL, in Prisma, or in the
    // selection set. It also selected `userId` until issue #359.
    const raw = { id: '1', name: 'Costco' }

    // When deserializing
    const result = deserializeVendor(raw)

    // Then createdAt is a valid Date at the epoch — never an Invalid Date,
    // whose NaN getTime() silently no-ops every comparator that touches it
    expect(Number.isNaN(result.createdAt.getTime())).toBe(false)
    expect(result.createdAt).toEqual(new Date(0))
  })

  it('falls back to epoch rather than an Invalid Date for an unparseable createdAt', () => {
    const result = deserializeVendor({
      id: '1',
      name: 'Costco',
      createdAt: 'nope',
    })
    expect(Number.isNaN(result.createdAt.getTime())).toBe(false)
    expect(result.createdAt).toEqual(new Date(0))
  })
})

describe('deserializeRecipe', () => {
  it('converts createdAt and updatedAt ISO strings to Date (local-backup shape)', () => {
    // Given a recipe as a *local* backup carries it — ISO 8601 timestamps. The
    // cloud sends neither field; see the next test.
    const raw = {
      id: '1',
      name: 'Pasta',
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }
    const result = deserializeRecipe(raw)
    expect(result.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'))
    expect(result.updatedAt).toEqual(new Date('2026-02-01T00:00:00.000Z'))
  })

  it('falls back to epoch for the cloud wire shape, which has no timestamps', () => {
    // Given a recipe exactly as GetRecipes returns it — `Recipe { id, name,
    // items, lastCookedAt }` in recipe.graphql, with no createdAt/updatedAt in
    // the SDL, in Prisma, or in the selection set. It also selected `userId`
    // until issue #359.
    const raw = {
      id: '1',
      name: 'Pasta',
      items: [],
      lastCookedAt: null,
    }

    // When deserializing
    const result = deserializeRecipe(raw)

    // Then both timestamps are valid Dates at the epoch, never Invalid Dates
    expect(Number.isNaN(result.createdAt.getTime())).toBe(false)
    expect(Number.isNaN(result.updatedAt.getTime())).toBe(false)
    expect(result.createdAt).toEqual(new Date(0))
    expect(result.updatedAt).toEqual(new Date(0))
  })

  it('falls back to epoch rather than an Invalid Date for unparseable timestamps', () => {
    const result = deserializeRecipe({
      id: '1',
      name: 'Pasta',
      items: [],
      createdAt: 'nope',
      updatedAt: 'nope',
    })
    expect(Number.isNaN(result.createdAt.getTime())).toBe(false)
    expect(Number.isNaN(result.updatedAt.getTime())).toBe(false)
    expect(result.createdAt).toEqual(new Date(0))
    expect(result.updatedAt).toEqual(new Date(0))
  })

  it('converts lastCookedAt when present', () => {
    const raw = {
      id: '1',
      name: 'Pasta',
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
      lastCookedAt: '2026-03-01T00:00:00.000Z',
    }
    const result = deserializeRecipe(raw)
    expect(result.lastCookedAt).toBeInstanceOf(Date)
    expect(result.lastCookedAt).toEqual(new Date('2026-03-01T00:00:00.000Z'))
  })

  it('leaves lastCookedAt undefined when absent', () => {
    const raw = {
      id: '1',
      name: 'Pasta',
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }
    const result = deserializeRecipe(raw)
    expect(result.lastCookedAt).toBeUndefined()
  })
})

describe('deserializeShelf', () => {
  it('reads consumable: null from GraphQL as no rule (no key), and keeps a rule', () => {
    // Given one shelf with no rule (GraphQL answers null) and one with a rule
    const noRule = deserializeShelf({
      id: '1',
      name: 'Any',
      filterConfig: {
        tagIds: null,
        vendorIds: null,
        recipeIds: null,
        consumable: null,
      },
    })
    const withRule = deserializeShelf({
      id: '2',
      name: 'Food',
      filterConfig: {
        tagIds: null,
        vendorIds: null,
        recipeIds: null,
        consumable: 'consumable',
      },
    })

    // Then "no rule" is a missing key, the same as a local shelf
    expect(Object.keys(noRule.filterConfig ?? {})).not.toContain('consumable')
    expect(withRule.filterConfig?.consumable).toBe('consumable')
  })

  it('normalizes null filterConfig array fields to empty arrays', () => {
    // Given a raw shelf with null filterConfig array fields (as returned by GraphQL)
    const raw = {
      id: '1',
      name: 'My Shelf',
      filterConfig: {
        tagIds: null,
        vendorIds: null,
        recipeIds: null,
      },
    }

    // When the shelf is deserialized
    const result = deserializeShelf(raw)

    // Then null array fields are normalized to empty arrays
    expect(result.filterConfig?.tagIds).toEqual([])
    expect(result.filterConfig?.vendorIds).toEqual([])
    expect(result.filterConfig?.recipeIds).toEqual([])
  })

  it('preserves non-null filterConfig array fields unchanged', () => {
    // Given a raw shelf with populated filterConfig arrays
    const raw = {
      id: '1',
      name: 'My Shelf',
      filterConfig: {
        tagIds: ['tag-1', 'tag-2'],
        vendorIds: ['vendor-1'],
        recipeIds: [],
      },
    }

    // When the shelf is deserialized
    const result = deserializeShelf(raw)

    // Then the arrays are passed through unchanged
    expect(result.filterConfig?.tagIds).toEqual(['tag-1', 'tag-2'])
    expect(result.filterConfig?.vendorIds).toEqual(['vendor-1'])
    expect(result.filterConfig?.recipeIds).toEqual([])
  })

  it('uses epoch as fallback when createdAt/updatedAt are absent', () => {
    // Given a shelf without timestamps
    const raw = { id: '1', name: 'My Shelf' }

    // When deserialized
    const result = deserializeShelf(raw)

    // Then epoch is used as fallback
    expect(result.createdAt).toEqual(new Date(0))
    expect(result.updatedAt).toEqual(new Date(0))
  })

  it('falls back to epoch rather than an Invalid Date for unparseable timestamps', () => {
    // Given a shelf whose timestamps are present but unparseable — the guard
    // `raw.createdAt ? new Date(...) : new Date(0)` passes this through as an
    // Invalid Date; `parseWireDate` does not
    const raw = {
      id: '1',
      name: 'My Shelf',
      createdAt: 'nope',
      updatedAt: 'nope',
    }

    // When deserialized
    const result = deserializeShelf(raw)

    // Then epoch is used, and neither field is an Invalid Date
    expect(Number.isNaN(result.createdAt.getTime())).toBe(false)
    expect(Number.isNaN(result.updatedAt.getTime())).toBe(false)
    expect(result.createdAt).toEqual(new Date(0))
    expect(result.updatedAt).toEqual(new Date(0))
  })
})

describe('deserializeLocation', () => {
  it('converts the cloud wire shape to Dates', () => {
    // Given a location exactly as GetLocations returns it — createdAt and
    // updatedAt are `String!` in location.graphql, sent as ISO 8601
    const raw = {
      __typename: 'Location',
      id: 'clw3k1q2a0000s9f8h7g6d5e4',
      name: 'Warehouse',
      order: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    }

    // When deserializing
    const result = deserializeLocation(raw)

    // Then both timestamps are Dates and the rest is carried through
    expect(result.createdAt).toBeInstanceOf(Date)
    expect(result.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'))
    expect(result.updatedAt).toEqual(new Date('2026-02-01T00:00:00.000Z'))
    expect(result.name).toBe('Warehouse')
    expect(result.order).toBe(0)
    // Cloud rows carry no `isDefault` (households task 3.12), and none is
    // invented here
    expect(result.isDefault).toBeUndefined()
  })

  it('falls back to epoch rather than an Invalid Date for missing timestamps', () => {
    // Given a payload with no timestamps at all — `new Date(undefined)` would
    // build an Invalid Date here, which is issue #263's exact failure
    const result = deserializeLocation({ id: '1', name: 'Warehouse', order: 0 })

    // Then both are valid Dates at the epoch
    expect(Number.isNaN(result.createdAt.getTime())).toBe(false)
    expect(Number.isNaN(result.updatedAt.getTime())).toBe(false)
    expect(result.createdAt).toEqual(new Date(0))
    expect(result.updatedAt).toEqual(new Date(0))
  })

  it('parses the epoch-millis digit-string form a cloud backup can carry', () => {
    // Given the digit-string form `new Date(raw)` cannot parse (see parseWireDate)
    const result = deserializeLocation({
      id: '1',
      name: 'Warehouse',
      order: 0,
      createdAt: '1767225600000',
      updatedAt: '1767225600000',
    })

    // Then it round-trips to the same instant, not an Invalid Date
    expect(result.createdAt).toEqual(new Date(1767225600000))
    expect(result.updatedAt).toEqual(new Date(1767225600000))
  })
})

describe('deserializeCart', () => {
  it('converts lastPurchasedAt ISO string to Date', () => {
    const raw = { id: 'vendor-1', lastPurchasedAt: '2026-01-01T00:00:00.000Z' }
    const result = deserializeCart(raw)
    expect(result.lastPurchasedAt).toBeInstanceOf(Date)
    expect(result.lastPurchasedAt).toEqual(new Date('2026-01-01T00:00:00.000Z'))
  })

  it('converts an epoch-millis lastPurchasedAt string to Date', () => {
    // Given a cart as the cloud shipped it while `Cart.lastPurchasedAt` had no
    // type resolver: epoch millis as a digit-string, not ISO 8601. Every backup
    // exported in that window still carries this shape.
    const raw = { id: 'vendor-1', lastPurchasedAt: '1787827334343' }

    // When deserializing
    const result = deserializeCart(raw)

    // Then it is a valid Date at that instant — never an Invalid Date, whose
    // NaN getTime() silently defeats the shopping page's last-purchased sort
    expect(result.lastPurchasedAt).toBeInstanceOf(Date)
    expect(Number.isNaN((result.lastPurchasedAt as Date).getTime())).toBe(false)
    expect((result.lastPurchasedAt as Date).getTime()).toBe(1787827334343)
  })

  it('passes an existing Date through unchanged', () => {
    const date = new Date('2026-01-01T00:00:00.000Z')
    const result = deserializeCart({ id: 'vendor-1', lastPurchasedAt: date })
    expect(result.lastPurchasedAt).toEqual(date)
  })

  it('never emits an Invalid Date for an unparseable lastPurchasedAt', () => {
    const result = deserializeCart({ id: 'vendor-1', lastPurchasedAt: 'nope' })
    expect(result.lastPurchasedAt).toBeUndefined()
  })

  it('leaves lastPurchasedAt undefined when absent', () => {
    const raw = { id: 'vendor-1' }
    const result = deserializeCart(raw)
    expect(result.lastPurchasedAt).toBeUndefined()
  })
})

describe('deserializeItemStock', () => {
  // A cloud row always carries `isActive` (`ItemStock.isActive: Boolean!`).
  // `false` must survive the read: with target 5 the old rule would call this
  // row active.
  it('keeps the "Active here" switch, false and true', () => {
    const row = {
      __typename: 'ItemStock',
      id: 's1',
      itemId: 'i1',
      locationId: 'l1',
      targetQuantity: 5,
      refillThreshold: 1,
      packedQuantity: 2,
      unpackedQuantity: 0,
      dueDate: null,
      createdAt: '2026-11-27T00:00:00.000Z',
      updatedAt: '2026-11-27T00:00:00.000Z',
    }
    expect(deserializeItemStock({ ...row, isActive: false }).isActive).toBe(
      false,
    )
    expect(
      deserializeItemStock({ ...row, targetQuantity: 0, isActive: true })
        .isActive,
    ).toBe(true)
  })
})

// Catalog names plan task W.1. GraphQL answers each names map as a list of
// `{ lang, value }` pairs; the web keeps a map. A result with no pairs (a
// cache entry saved before task W.4 made the documents select `names`) gets
// a map built from the old `name`, the same as a Dexie row with no map
// (`lib/catalogRows.ts`).
describe('catalog names from GraphQL', () => {
  const pairs = [
    { __typename: 'LocalizedName', lang: 'en', value: 'Milk' },
    { __typename: 'LocalizedName', lang: 'tw', value: '牛奶' },
  ]
  const both = { en: 'Milk', tw: '牛奶' }

  it('turns the pairs into a map for every catalog type', () => {
    const base = { id: '1', name: 'Milk', names: pairs }
    expect(
      deserializeItem({
        ...base,
        tagIds: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }).names,
    ).toEqual(both)
    expect(deserializeVendor(base).names).toEqual(both)
    expect(deserializeRecipe({ ...base, items: [] }).names).toEqual(both)
    expect(deserializeShelf({ ...base, type: 'selection' }).names).toEqual(both)
    expect(deserializeTag({ ...base, typeId: 't' }).names).toEqual(both)
    expect(deserializeTagType({ ...base, color: 'blue' }).names).toEqual(both)
  })

  it('turns the two unit pair lists of an item into maps', () => {
    const item = deserializeItem({
      id: '1',
      name: 'Milk',
      names: pairs,
      packageUnit: 'bottle',
      packageUnitNames: [
        { lang: 'en', value: 'bottle' },
        { lang: 'tw', value: '瓶' },
      ],
      measurementUnit: null,
      measurementUnitNames: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(item.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(item.measurementUnitNames).toEqual({})
  })

  it('builds the maps from the old fields when the result has no pairs', () => {
    const item = deserializeItem({
      id: '1',
      name: '牛奶',
      packageUnit: '瓶',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(item.names).toEqual({ tw: '牛奶' })
    expect(item.packageUnitNames).toEqual({ tw: '瓶' })
    expect(item.measurementUnitNames).toEqual({})
    expect(deserializeVendor({ id: 'v', name: '全聯' }).names).toEqual({
      tw: '全聯',
    })
    expect(
      deserializeTag({ id: 't', name: '乳製品', typeId: 'x' }).names,
    ).toEqual({ tw: '乳製品' })
  })

  it('keeps the pairs, not the old name, when both are there', () => {
    // The old name is TW Mandarin and the pairs have only `en`, so a merge of the
    // two would add a `tw` key and fail here.
    expect(
      deserializeTag({
        id: 't',
        name: '乳製品',
        names: [{ lang: 'en', value: 'X' }],
        typeId: 'x',
      }).names,
    ).toEqual({ en: 'X' })
  })

  it('builds the name map from the old name when the pairs hold no name', () => {
    expect(
      deserializeVendor({ id: 'v', name: '全聯', names: [] }).names,
    ).toEqual({ tw: '全聯' })
    expect(
      deserializeVendor({
        id: 'v',
        name: '全聯',
        names: [{ lang: 'fr', value: 'x' }],
      }).names,
    ).toEqual({ tw: '全聯' })
  })

  it('keeps an empty unit pair list: an empty unit map means "no unit"', () => {
    const item = deserializeItem({
      id: '1',
      name: 'Milk',
      packageUnit: 'bottle',
      packageUnitNames: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(item.packageUnitNames).toEqual({})
  })

  it('keeps a map that is already a map (a row from a backup file)', () => {
    // `importData.ts` runs backup rows through `deserializeRecipe`, and a
    // backup file stores the map, not pairs (design, *Import and export*).
    expect(
      deserializeRecipe({ id: 'r', name: 'Toast', names: both, items: [] })
        .names,
    ).toEqual(both)
  })
})
