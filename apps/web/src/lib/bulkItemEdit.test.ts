import { describe, expect, it } from 'vitest'
import {
  type BulkItem,
  bulkCanEditCatalog,
  bulkFieldState,
  bulkInput,
  bulkLinkChanges,
  bulkLinkState,
  mergeRecipeUpdates,
  nextLinkChoice,
  numbersEnabled,
  numberUnitLabel,
  packedMustBeWhole,
  packedUnitLabel,
  plansForConsumableOff,
  plansForConsumeAmount,
  stockConversionsFromPlans,
  unpackedAllowed,
  wholeNumbersOnly,
} from './bulkItemEdit'
import { planItemSettingsChange } from './itemSettingsChange'

// A picked item joined with its row at the active location. Each test
// changes only the fields it is about.
function item(id: string, extra: Partial<BulkItem> = {}): BulkItem {
  return {
    id,
    name: id,
    targetUnit: 'package',
    consumeAmount: 1,
    amountPerPackage: undefined,
    packageUnitNames: { en: 'bag' },
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    isActive: true,
    consumable: true,
    expirationMode: 'disabled',
    ...extra,
  }
}

const grams = (id: string, extra: Partial<BulkItem> = {}) =>
  item(id, {
    targetUnit: 'measurement',
    measurementUnitNames: { en: 'g' },
    amountPerPackage: 500,
    consumeAmount: 100,
    ...extra,
  })

describe('bulkFieldState (B9)', () => {
  it('shows the value every item holds, or Mixed, for a number', () => {
    expect(bulkFieldState([item('a'), item('b')], 'targetQuantity')).toEqual({
      kind: 'same',
      value: 2,
    })
    expect(
      bulkFieldState(
        [item('a'), item('b', { targetQuantity: 3 })],
        'targetQuantity',
      ),
    ).toEqual({ kind: 'mixed' })
  })

  it('reads a switch the way the app does (a missing value is on)', () => {
    // A missing `consumable` means consumable
    expect(
      bulkFieldState(
        [item('a', { consumable: undefined }), item('b')],
        'consumable',
      ),
    ).toEqual({ kind: 'same', value: true })
    expect(
      bulkFieldState([item('a'), item('b', { isActive: false })], 'isActive'),
    ).toEqual({ kind: 'mixed' })
  })

  it('compares the unit map by its names, not by the object', () => {
    // The same names with spaces and the old field: the same unit
    expect(
      bulkFieldState(
        [
          item('a', { packageUnitNames: { en: ' bag ', tw: '袋' } }),
          item('b', { packageUnitNames: { en: 'bag', tw: '袋' } }),
        ],
        'packageUnitNames',
      ),
    ).toEqual({ kind: 'same', value: { en: 'bag', tw: '袋' } })
    // Another TW name: Mixed
    expect(
      bulkFieldState(
        [
          item('a', { packageUnitNames: { en: 'bag', tw: '袋' } }),
          item('b', { packageUnitNames: { en: 'bag', tw: '包' } }),
        ],
        'packageUnitNames',
      ),
    ).toEqual({ kind: 'mixed' })
  })

  it('infers the expiration mode of an old row, as the Info tab does', () => {
    // No stored mode, but days set: "days from purchase"
    expect(
      bulkFieldState(
        [
          item('a', { expirationMode: undefined, estimatedDueDays: 7 }),
          item('b', { expirationMode: 'days from purchase' }),
        ],
        'expirationMode',
      ),
    ).toEqual({ kind: 'same', value: 'days from purchase' })
    expect(
      bulkFieldState(
        [item('a'), item('b', { expirationMode: 'date' })],
        'expirationMode',
      ),
    ).toEqual({ kind: 'mixed' })
  })
})

describe('numbersEnabled and numberUnitLabel (B10, B12)', () => {
  it('packages with different names: numbers on, label "packs"', () => {
    const items = [
      item('a', { packageUnitNames: { en: 'bag' } }),
      item('b', { packageUnitNames: { en: 'bottle' } }),
    ]
    expect(numbersEnabled(items, false)).toBe(true)
    expect(numberUnitLabel(items, 'en')).toEqual({ kind: 'packs' })
  })

  it('packages with one name: the name is the label', () => {
    const items = [item('a'), item('b')]
    expect(numberUnitLabel(items, 'en')).toEqual({ kind: 'unit', unit: 'bag' })
  })

  it('g and g: numbers on, label "g"', () => {
    const items = [
      grams('a'),
      grams('b', { measurementUnitNames: { en: 'g', tw: '克' } }),
    ]
    expect(numbersEnabled(items, false)).toBe(true)
    expect(numberUnitLabel(items, 'en')).toEqual({ kind: 'unit', unit: 'g' })
  })

  it('g and ml: numbers off', () => {
    const items = [
      grams('a'),
      grams('b', { measurementUnitNames: { en: 'ml' } }),
    ]
    expect(numbersEnabled(items, false)).toBe(false)
    expect(numberUnitLabel(items, 'en')).toEqual({ kind: 'none' })
  })

  it('a package item and a g item: numbers off', () => {
    expect(numbersEnabled([item('a'), grams('b')], false)).toBe(false)
  })

  it('a Consumable change turns the numbers off, even for one unit', () => {
    expect(numbersEnabled([item('a'), item('b')], true)).toBe(false)
  })
})

describe('wholeNumbersOnly (B11)', () => {
  it('is true when an item is, or will be, not consumable', () => {
    const items = [item('a'), item('b', { consumable: false })]
    expect(wholeNumbersOnly(items, undefined)).toBe(true)
    expect(wholeNumbersOnly([item('a')], false)).toBe(true)
    // Turned on in this dialog: fractions are fine again
    expect(wholeNumbersOnly(items, true)).toBe(false)
    expect(wholeNumbersOnly([item('a')], undefined)).toBe(false)
  })
})

describe('plansForConsumableOff (B13)', () => {
  it('moves a g item to packages, divides its consume amount, and skips an item already off', () => {
    const flour = grams('flour')
    const plans = plansForConsumableOff({
      items: [flour, item('cup', { consumable: false }), item('rice')],
      recipes: [],
      stocksByItem: new Map([
        [
          'flour',
          [
            {
              locationId: 'home',
              unpackedQuantity: 250,
              targetQuantity: 1000,
              refillThreshold: 200,
            },
          ],
        ],
      ]),
      locations: [{ id: 'home', name: 'Home' }],
      language: 'en',
    })

    // The cup is already not consumable: no plan
    expect(plans.map((p) => p.itemId)).toEqual(['flour', 'rice'])
    const flourPlan = plans[0]
    // 100 g of a 500 g pack is 0.2 pack
    expect(flourPlan?.perItem).toEqual({
      itemId: 'flour',
      targetUnit: 'package',
      consumeAmount: 0.2,
    })
    // Opened stock goes, target and refill become whole packs
    expect(flourPlan?.plan.conversions).toEqual([
      expect.objectContaining({
        locationId: 'home',
        after: { unpackedQuantity: 0, targetQuantity: 2, refillThreshold: 1 },
      }),
    ])
    expect(plans[1]?.perItem).toBeUndefined()
  })
})

describe('plansForConsumableOff with no package size (review L4)', () => {
  it('moves the item to packages and keeps its consume amount, like quick edit Q3', () => {
    // Given an item in g with NO amount per package: nothing can convert
    // grams to packages (`unitToggleScale` gives null). Quick edit's
    // `handleConsumableChange` keeps the consume amount then too.
    const [plan] = plansForConsumableOff({
      items: [grams('flour', { amountPerPackage: undefined })],
      recipes: [],
      stocksByItem: new Map(),
      locations: undefined,
      language: 'en',
    })
    expect(plan?.perItem).toStrictEqual({
      itemId: 'flour',
      targetUnit: 'package',
    })
  })
})

describe('mergeRecipeUpdates (B17)', () => {
  it('two picked items in one recipe give one list with both new amounts', () => {
    // Given Soup holds Salt, Rice and Pepper (not picked)
    const soup = {
      id: 'soup',
      name: 'Soup',
      items: [
        { itemId: 'salt', defaultAmount: 3 },
        { itemId: 'rice', defaultAmount: 3 },
        { itemId: 'pepper', defaultAmount: 1 },
      ],
    }
    // When the consume amount becomes 2 for Salt and Rice
    const plans = ['salt', 'rice'].map((id) => ({
      itemId: id,
      plan: planItemSettingsChange({
        item: { id, targetUnit: 'package', consumeAmount: 1, consumable: true },
        next: {
          consumable: true,
          consumeAmount: 2,
          targetUnit: 'package',
          amountPerPackage: undefined,
        },
        recipes: [soup],
        stocks: [],
        locations: [],
        language: 'en',
      }),
    }))

    // Then one list, with both new amounts and Pepper kept
    expect(mergeRecipeUpdates(plans, [soup])).toEqual([
      {
        recipeId: 'soup',
        items: [
          { itemId: 'salt', defaultAmount: 4 },
          { itemId: 'rice', defaultAmount: 4 },
          { itemId: 'pepper', defaultAmount: 1 },
        ],
      },
    ])
  })
})

describe('bulkInput', () => {
  // `toStrictEqual`: a key sent as `undefined` counts as sent. `toEqual`
  // ignores it, and a mutation that sent every field stayed green with it.
  it('only Refill changed: the input has no other key', () => {
    expect(
      bulkInput({
        itemIds: ['a', 'b'],
        changes: { refillThreshold: 2 },
        locationId: 'home',
      }),
    ).toStrictEqual({
      itemIds: ['a', 'b'],
      locationId: 'home',
      stock: { refillThreshold: 2 },
    })
  })

  it('a setting only: no stock and no location', () => {
    expect(
      bulkInput({
        itemIds: ['a'],
        changes: { expirationThreshold: null },
        locationId: 'home',
      }),
    ).toStrictEqual({ itemIds: ['a'], settings: { expirationThreshold: null } })
  })

  it('Consumable off sends the per-item rows and the conversion rows', () => {
    expect(
      bulkInput({
        itemIds: ['flour', 'rice'],
        changes: { consumable: false, isActive: false },
        locationId: 'home',
        consumableOff: {
          plans: [
            {
              perItem: {
                itemId: 'flour',
                targetUnit: 'package',
                consumeAmount: 0.2,
              },
            },
            {},
          ],
          stockConversions: [
            {
              itemId: 'flour',
              locationId: 'home',
              quantities: {
                unpackedQuantity: 0,
                targetQuantity: 2,
                refillThreshold: 1,
              },
            },
          ],
        },
      }),
    ).toStrictEqual({
      itemIds: ['flour', 'rice'],
      locationId: 'home',
      stock: { isActive: false },
      settings: { consumable: false },
      perItem: [{ itemId: 'flour', targetUnit: 'package', consumeAmount: 0.2 }],
      stockConversions: [
        {
          itemId: 'flour',
          locationId: 'home',
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 2,
            refillThreshold: 1,
          },
        },
      ],
    })
  })
})

describe('bulkInput and the number lock (B12, review M1)', () => {
  it('a Consumable change drops Target, Refill and Amount per Consume', () => {
    // Given numbers typed BEFORE Consumable changed: the server refuses a
    // conversion and `stock` that both set Target, and `perItem` with
    // `settings.consumeAmount`
    expect(
      bulkInput({
        itemIds: ['a'],
        changes: {
          consumable: false,
          targetQuantity: 4,
          refillThreshold: 1,
          consumeAmount: 2,
          isActive: false,
        },
        locationId: 'home',
      }),
    ).toStrictEqual({
      itemIds: ['a'],
      locationId: 'home',
      stock: { isActive: false },
      settings: { consumable: false },
    })
  })
})

describe('bulkCanEditCatalog (B21)', () => {
  it('only once the role is known and allows the catalog', () => {
    expect(bulkCanEditCatalog({ roleKnown: true, canEditCatalog: true })).toBe(
      true,
    )
    expect(bulkCanEditCatalog({ roleKnown: true, canEditCatalog: false })).toBe(
      false,
    )
    expect(bulkCanEditCatalog({ roleKnown: false, canEditCatalog: true })).toBe(
      false,
    )
  })
})

describe('plansForConsumeAmount (B17)', () => {
  const recipe = {
    id: 'r1',
    name: 'Soup',
    items: [
      { itemId: 'a', defaultAmount: 2 },
      { itemId: 'b', defaultAmount: 3 },
      { itemId: 'c', defaultAmount: 1 },
    ],
  }

  it('gives one plan per picked item, with the recipe amounts re-snapped', () => {
    // Given two picked items in one recipe, and a third item not picked
    const plans = plansForConsumeAmount({
      items: [item('a'), item('b')],
      consumeAmount: 2,
      recipes: [recipe],
      language: 'en',
    })

    // Then each picked item has its own plan, and the third has none
    expect(plans.map((p) => p.itemId)).toEqual(['a', 'b'])
    // 3 snapped to a step of 2 is 4 (Math.round(1.5) * 2)
    expect(mergeRecipeUpdates(plans, [recipe])).toEqual([
      {
        recipeId: 'r1',
        items: [
          { itemId: 'a', defaultAmount: 2 },
          { itemId: 'b', defaultAmount: 4 },
          { itemId: 'c', defaultAmount: 1 },
        ],
      },
    ])
  })

  it('gives no plan for an item whose consume amount does not change', () => {
    const plans = plansForConsumeAmount({
      items: [item('a', { consumeAmount: 2 }), item('b')],
      consumeAmount: 2,
      recipes: [recipe],
      language: 'en',
    })
    expect(plans.map((p) => p.itemId)).toEqual(['b'])
  })
})

describe('stockConversionsFromPlans (B14)', () => {
  const stocks = new Map([
    [
      'a',
      [
        {
          locationId: 'home',
          unpackedQuantity: 0.5,
          targetQuantity: 2.5,
          refillThreshold: 1,
        },
        {
          locationId: 'office',
          unpackedQuantity: 0,
          targetQuantity: 1.5,
          refillThreshold: 0.5,
        },
      ],
    ],
  ])

  it('sends every row of every plan, with the typed whole numbers', () => {
    const plans = plansForConsumableOff({
      items: [item('a')],
      recipes: [],
      stocksByItem: stocks,
      locations: undefined,
      language: 'en',
    })

    const rows = stockConversionsFromPlans(plans, {
      a: { office: { targetQuantity: '5', refillThreshold: '2' } },
    })

    // The row the person did not edit keeps the plan's numbers; the edited
    // row takes the typed numbers. No `isActive` key (B14).
    expect(rows).toStrictEqual([
      {
        itemId: 'a',
        locationId: 'home',
        quantities: {
          unpackedQuantity: 0,
          targetQuantity: 3,
          refillThreshold: 1,
        },
      },
      {
        itemId: 'a',
        locationId: 'office',
        quantities: {
          unpackedQuantity: 0,
          targetQuantity: 5,
          refillThreshold: 2,
        },
      },
    ])
  })
})

describe('the amounts (bulk edit polish BP17 to BP19)', () => {
  it('Packed and Unpacked show Mixed when the rows differ', () => {
    // Given two items with 1 and 3 packs, and 0 and 0.5 opened
    const items = [
      item('a', { packedQuantity: 1, unpackedQuantity: 0 }),
      item('b', { packedQuantity: 3, unpackedQuantity: 0.5 }),
    ]
    expect(bulkFieldState(items, 'packedQuantity')).toEqual({ kind: 'mixed' })
    expect(bulkFieldState(items, 'unpackedQuantity')).toEqual({
      kind: 'mixed',
    })
  })

  it('Packed and Unpacked show the common value when the rows agree', () => {
    const items = [
      item('a', { packedQuantity: 2, unpackedQuantity: 0.5 }),
      item('b', { packedQuantity: 2, unpackedQuantity: 0.5 }),
    ]
    expect(bulkFieldState(items, 'packedQuantity')).toEqual({
      kind: 'same',
      value: 2,
    })
    expect(bulkFieldState(items, 'unpackedQuantity')).toEqual({
      kind: 'same',
      value: 0.5,
    })
  })

  it('bulkInput sends only the changed amount, in stock', () => {
    expect(
      bulkInput({
        itemIds: ['a', 'b'],
        changes: { packedQuantity: 2 },
        locationId: 'home',
      }),
    ).toStrictEqual({
      itemIds: ['a', 'b'],
      locationId: 'home',
      stock: { packedQuantity: 2 },
    })
    expect(
      bulkInput({
        itemIds: ['a'],
        changes: { unpackedQuantity: 0 },
        locationId: 'home',
      }),
    ).toStrictEqual({
      itemIds: ['a'],
      locationId: 'home',
      stock: { unpackedQuantity: 0 },
    })
  })

  it('a Consumable change drops the amounts too (BP19)', () => {
    expect(
      bulkInput({
        itemIds: ['a'],
        changes: { consumable: false, packedQuantity: 2, unpackedQuantity: 0 },
        locationId: 'home',
      }),
    ).toStrictEqual({ itemIds: ['a'], settings: { consumable: false } })
  })

  it('unpackedAllowed is false when one item is not consumable', () => {
    expect(unpackedAllowed([item('a'), item('b', { consumable: false })])).toBe(
      false,
    )
  })

  it('unpackedAllowed is false for "g" and "ml"', () => {
    expect(
      unpackedAllowed([
        grams('a'),
        grams('b', { measurementUnitNames: { en: 'ml' } }),
      ]),
    ).toBe(false)
  })

  it('unpackedAllowed is true for "bag" and "bottle", both in packages', () => {
    expect(
      unpackedAllowed([
        item('a', { packageUnitNames: { en: 'bag' } }),
        item('b', { packageUnitNames: { en: 'bottle' } }),
      ]),
    ).toBe(true)
  })

  it('packedMustBeWhole is true when any item is not consumable', () => {
    expect(
      packedMustBeWhole([item('a'), item('b', { consumable: false })]),
    ).toBe(true)
    expect(packedMustBeWhole([item('a'), item('b')])).toBe(false)
  })

  it('packedUnitLabel: the shared package unit, else "packs"', () => {
    // A g item still counts packages in Packed, so its PACKAGE unit counts
    expect(
      packedUnitLabel(
        [
          grams('a', { packageUnitNames: { en: 'bag' } }),
          item('b', { packageUnitNames: { en: 'bag' } }),
        ],
        'en',
      ),
    ).toEqual({ kind: 'unit', unit: 'bag' })
    expect(
      packedUnitLabel(
        [
          item('a', { packageUnitNames: { en: 'bag' } }),
          item('b', { packageUnitNames: { en: 'box' } }),
        ],
        'en',
      ),
    ).toEqual({ kind: 'packs' })
    expect(
      packedUnitLabel([item('a', { packageUnitNames: {} })], 'en'),
    ).toEqual({ kind: 'packs' })
  })
})

describe('tags and vendors (issue #715)', () => {
  it('bulkLinkState: all, none or some of the picked items have the row', () => {
    const items = [
      item('a', { tagIds: ['t1', 't2'], vendorIds: ['v1'] }),
      item('b', { tagIds: ['t1'] }),
    ]
    expect(bulkLinkState(items, 'tagIds', 't1')).toBe('all')
    expect(bulkLinkState(items, 'tagIds', 't2')).toBe('some')
    expect(bulkLinkState(items, 'tagIds', 't3')).toBe('none')
    // An item with no vendor list has no vendor
    expect(bulkLinkState(items, 'vendorIds', 'v1')).toBe('some')
    expect(bulkLinkState([], 'tagIds', 't1')).toBe('none')
  })

  it('nextLinkChoice: a dash row goes to ticked, empty, then back to the dash', () => {
    expect(nextLinkChoice('some', undefined)).toBe('add')
    expect(nextLinkChoice('some', 'add')).toBe('remove')
    expect(nextLinkChoice('some', 'remove')).toBeUndefined()
  })

  it('nextLinkChoice: a ticked or empty row toggles, and its start means "not touched"', () => {
    expect(nextLinkChoice('all', undefined)).toBe('remove')
    expect(nextLinkChoice('all', 'remove')).toBeUndefined()
    expect(nextLinkChoice('none', undefined)).toBe('add')
    expect(nextLinkChoice('none', 'add')).toBeUndefined()
  })

  it('bulkLinkChanges: splits the choices, and drops a row that no longer exists', () => {
    expect(
      bulkLinkChanges({ t1: 'add', t2: 'remove', gone: 'add' }, ['t1', 't2']),
    ).toEqual({ add: ['t1'], remove: ['t2'] })
    expect(bulkLinkChanges({}, ['t1'])).toEqual({ add: [], remove: [] })
  })

  it('bulkInput sends only the non-empty link lists', () => {
    const input = bulkInput({
      itemIds: ['a', 'b'],
      changes: { addTagIds: ['t1'], removeTagIds: [], removeVendorIds: ['v1'] },
    })
    expect(input).toEqual({
      itemIds: ['a', 'b'],
      addTagIds: ['t1'],
      removeVendorIds: ['v1'],
    })
    // Links only: no `stock`, no `settings`
    expect(input.settings).toBeUndefined()
    expect(input.stock).toBeUndefined()
  })
})
