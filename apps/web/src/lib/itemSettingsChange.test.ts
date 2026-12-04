import { describe, expect, it } from 'vitest'
import {
  amountsInTrackedUnit,
  CONSUME_AMOUNT_MIN,
  calcNewDefault,
  calcRecipeDefaultAfterUnitSwitch,
  changedSettingGroups,
  changedStockSettings,
  consumeAmountStep,
  conversionEditErrors,
  conversionEditState,
  conversionsWithEdits,
  editsFromPlan,
  type ItemSettingsNext,
  type ItemSettingsPlan,
  lockedConversionLocations,
  planItemSettingsChange,
  recipeUpdatesFor,
  reseedEdits,
  settingsToItemUpdates,
  stepConsumeAmount,
  storedStockSettings,
  switchedToUnitOf,
  unitToggleScale,
} from './itemSettingsChange'

const ITEM_ID = 'item-rice'

// A consumable item tracked in packages, one pack per consume.
const item = {
  id: ITEM_ID,
  targetUnit: 'package' as const,
  consumeAmount: 1,
  consumable: true,
}

// The item's settings as stored: the "nothing changed" next value.
const sameAsStored: ItemSettingsNext = {
  consumable: true,
  consumeAmount: 1,
  targetUnit: 'package',
  amountPerPackage: '',
}

const locations = [
  { id: 'loc-home', name: 'Home' },
  { id: 'loc-cabin', name: 'Cabin' },
  { id: 'loc-office', name: 'Office' },
]

function stock(
  locationId: string,
  unpackedQuantity: number,
  targetQuantity: number,
  refillThreshold: number,
) {
  return { locationId, unpackedQuantity, targetQuantity, refillThreshold }
}

function recipe(
  id: string,
  items: { itemId: string; defaultAmount: number }[],
) {
  return { id, name: `recipe ${id}`, items }
}

describe('planItemSettingsChange', () => {
  it('user sees no plan for a package unit change', () => {
    // Given an item in a recipe and stocked with opened packs
    const recipes = [recipe('r1', [{ itemId: ITEM_ID, defaultAmount: 3 }])]
    const stocks = [stock('loc-home', 0.5, 2.5, 1)]

    // When only the package unit changes (the plan does not read the package
    // unit, so its next value is the same as stored)
    const plan = planItemSettingsChange({
      item,
      next: sameAsStored,
      recipes,
      stocks,
      locations,
      language: 'en',
    })

    // Then nothing else is rewritten
    expect(plan).toEqual({
      adjustments: [],
      conversions: [],
      toNonConsumable: false,
      removedFromRecipes: 0,
    })
  })

  it('user sees every location rounded up and opened packs removed when Consumable goes off', () => {
    // Given three locations, listed out of order; the cabin is already whole
    const stocks = [
      stock('loc-office', 0.3, 1, 0),
      stock('loc-cabin', 0, 2, 1),
      stock('loc-home', 0.5, 2.5, 1.5),
    ]

    // When Consumable goes off
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, consumable: false },
      recipes: [],
      stocks,
      locations,
      language: 'en',
    })

    // Then the two locations whose numbers move get a row, in location order,
    // and the whole one is skipped
    expect(plan.toNonConsumable).toBe(true)
    expect(plan.conversions).toEqual([
      {
        locationId: 'loc-home',
        locationName: 'Home',
        before: {
          unpackedQuantity: 0.5,
          targetQuantity: 2.5,
          refillThreshold: 1.5,
        },
        after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 2 },
      },
      {
        locationId: 'loc-office',
        locationName: 'Office',
        before: {
          unpackedQuantity: 0.3,
          targetQuantity: 1,
          refillThreshold: 0,
        },
        after: { unpackedQuantity: 0, targetQuantity: 1, refillThreshold: 0 },
      },
    ])
  })

  it('user sees the recipes the item leaves counted when Consumable goes off', () => {
    // Given two recipes that hold the item and one that holds another item
    const recipes = [
      recipe('r1', [{ itemId: ITEM_ID, defaultAmount: 3 }]),
      recipe('r2', [
        { itemId: 'item-other', defaultAmount: 1 },
        { itemId: ITEM_ID, defaultAmount: 2 },
      ]),
      recipe('r3', [{ itemId: 'item-other', defaultAmount: 1 }]),
    ]

    // When Consumable goes off
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, consumable: false },
      recipes,
      stocks: [],
      locations,
      language: 'en',
    })

    // Then the two recipes holding it are counted, and no amount is adjusted
    // (the item leaves them)
    expect(plan.removedFromRecipes).toBe(2)
    expect(plan.adjustments).toEqual([])
  })

  it('user sees each recipe amount snapped to a new consume amount', () => {
    // Given recipes with amounts 3, 4 and 0, and one recipe of another item
    const recipes = [
      recipe('r1', [{ itemId: ITEM_ID, defaultAmount: 3 }]),
      recipe('r2', [{ itemId: ITEM_ID, defaultAmount: 4 }]),
      recipe('r3', [{ itemId: ITEM_ID, defaultAmount: 0 }]),
      recipe('r4', [{ itemId: 'item-other', defaultAmount: 3 }]),
    ]
    const stocks = [stock('loc-home', 0.5, 2, 1)]

    // When the consume amount goes from 1 to 2
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, consumeAmount: 2 },
      recipes,
      stocks,
      locations,
      language: 'en',
    })

    // Then 3 snaps to 4; 4 is already a multiple of 2 and 0 stays 0, so
    // neither is listed; no location moves
    expect(plan.adjustments).toEqual([
      { recipeId: 'r1', recipeName: 'recipe r1', oldAmount: 3, newAmount: 4 },
    ])
    expect(plan.conversions).toEqual([])
    expect(plan.removedFromRecipes).toBe(0)

    // And the recipe write keeps the other rows of the recipe as they are
    expect(recipeUpdatesFor(plan, recipes, ITEM_ID)).toEqual([
      { recipeId: 'r1', items: [{ itemId: ITEM_ID, defaultAmount: 4 }] },
    ])
  })

  it('user sees a unit switch convert every location', () => {
    // Given an item in a recipe, stocked at two locations
    const recipes = [
      recipe('r1', [
        { itemId: 'item-other', defaultAmount: 1 },
        { itemId: ITEM_ID, defaultAmount: 1 },
      ]),
    ]
    const stocks = [stock('loc-cabin', 0, 1, 0), stock('loc-home', 0.5, 2, 1)]

    // When the item switches to measurement, 500 per package, 50 per consume
    const plan = planItemSettingsChange({
      item,
      next: {
        ...sameAsStored,
        targetUnit: 'measurement',
        amountPerPackage: '500',
        consumeAmount: 50,
      },
      recipes,
      stocks,
      locations,
      language: 'en',
    })

    // Then every location converts by the same factor, in location order
    expect(plan.toNonConsumable).toBe(false)
    expect(plan.conversions).toEqual([
      {
        locationId: 'loc-home',
        locationName: 'Home',
        before: {
          unpackedQuantity: 0.5,
          targetQuantity: 2,
          refillThreshold: 1,
        },
        after: {
          unpackedQuantity: 250,
          targetQuantity: 1000,
          refillThreshold: 500,
        },
      },
      {
        locationId: 'loc-cabin',
        locationName: 'Cabin',
        before: { unpackedQuantity: 0, targetQuantity: 1, refillThreshold: 0 },
        after: { unpackedQuantity: 0, targetQuantity: 500, refillThreshold: 0 },
      },
    ])
    // And the recipe amount is converted too
    expect(plan.adjustments).toEqual([
      { recipeId: 'r1', recipeName: 'recipe r1', oldAmount: 1, newAmount: 500 },
    ])
    expect(recipeUpdatesFor(plan, recipes, ITEM_ID)).toEqual([
      {
        recipeId: 'r1',
        items: [
          { itemId: 'item-other', defaultAmount: 1 },
          { itemId: ITEM_ID, defaultAmount: 500 },
        ],
      },
    ])
  })
})

describe('planItemSettingsChange — recipe names (catalog names)', () => {
  // The mirror `name` is in the OTHER language, so a plan that reads it
  // gives the wrong name in both apps.
  const soup = {
    id: 'r-soup',
    name: '湯',
    names: { en: 'Soup', tw: '湯' },
    items: [{ itemId: ITEM_ID, defaultAmount: 3 }],
  }

  it.each([
    ['tw', '湯'],
    ['en', 'Soup'],
  ] as const)('user sees the recipe name in the app language (%s)', (language, shown) => {
    // When the consume amount changes, so the recipe amount moves
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, consumeAmount: 2 },
      recipes: [{ ...soup, name: language === 'tw' ? 'Soup' : '湯' }],
      stocks: [],
      locations,
      language,
    })

    // Then the adjusted recipe is named in the app language
    expect(plan.adjustments.map((a) => a.recipeName)).toEqual([shown])
  })
})

describe('storedStockSettings', () => {
  it('shows a missing consumable as on and a missing package unit as empty', () => {
    expect(storedStockSettings({ consumeAmount: 2 })).toEqual({
      consumable: true,
      packageUnitNames: {},
      consumeAmount: 2,
      targetUnit: 'package',
      measurementUnitNames: {},
      amountPerPackage: undefined,
      expirationMode: 'disabled',
      estimatedDueDays: undefined,
      expirationThreshold: undefined,
    })
  })

  it('reads the advanced settings of a measured item with an expiration', () => {
    expect(
      storedStockSettings({
        consumeAmount: 50,
        targetUnit: 'measurement',
        measurementUnit: 'g',
        amountPerPackage: 500,
        expirationMode: 'days from purchase',
        estimatedDueDays: 7,
        expirationThreshold: 2,
      }),
    ).toMatchObject({
      targetUnit: 'measurement',
      measurementUnitNames: { en: 'g' },
      amountPerPackage: 500,
      expirationMode: 'days from purchase',
      estimatedDueDays: 7,
      expirationThreshold: 2,
    })
  })

  it('shows the days only in days-from-purchase mode', () => {
    // An old row in date mode that still holds days: the days are not a
    // setting of that mode
    expect(
      storedStockSettings({
        consumeAmount: 1,
        expirationMode: 'date',
        estimatedDueDays: 7,
      }).estimatedDueDays,
    ).toBeUndefined()
  })

  it('reads the package unit map, and fills it from the old field when missing', () => {
    expect(
      storedStockSettings({
        consumeAmount: 1,
        packageUnit: 'bag',
        packageUnitNames: { en: 'bag', tw: '袋' },
      }).packageUnitNames,
    ).toEqual({ en: 'bag', tw: '袋' })
    expect(
      storedStockSettings({ consumeAmount: 1, packageUnit: 'bag' })
        .packageUnitNames,
    ).toEqual({ en: 'bag' })
  })
})

describe('changedStockSettings', () => {
  // An item with no package unit stored.
  const stored = { consumable: true, consumeAmount: 1 }
  // The advanced settings of an item that has none stored: tracked in
  // packages, no measurement unit, no expiration (quick edit settings UX).
  const ADV = {
    targetUnit: 'package' as const,
    measurementUnitNames: {},
    amountPerPackage: undefined,
    expirationMode: 'disabled' as const,
    estimatedDueDays: undefined,
    expirationThreshold: undefined,
  }

  it('returns no key for a value typed back to the original', () => {
    // The package unit was typed and then cleared again: '' is the stored
    // "no package unit", not a change
    expect(
      changedStockSettings(stored, {
        ...ADV,
        consumable: true,
        packageUnitNames: {},
        consumeAmount: 1,
      }),
    ).toEqual({})
  })

  it('treats a stored item with no consumable field as consumable', () => {
    // Old Dexie rows and backups have no `consumable` field: missing means
    // consumable (`isConsumable`), so a switch left on is no change
    expect(
      changedStockSettings(
        { consumeAmount: 1 },
        { ...ADV, consumable: true, packageUnitNames: {}, consumeAmount: 1 },
      ),
    ).toEqual({})
  })

  it('treats an emptied package unit as a change to an empty map', () => {
    expect(
      changedStockSettings(
        { ...stored, packageUnit: 'bag' },
        { ...ADV, consumable: true, packageUnitNames: {}, consumeAmount: 1 },
      ),
    ).toEqual({ packageUnitNames: {} })
  })

  it('returns only the changed keys', () => {
    expect(
      changedStockSettings(
        { ...stored, packageUnit: 'bag' },
        {
          ...ADV,
          consumable: false,
          packageUnitNames: { en: 'bag' },
          consumeAmount: 2,
        },
      ),
    ).toEqual({ consumable: false, consumeAmount: 2 })
  })

  it('sees a change in one language of the package unit map', () => {
    // Given an item with the unit in both languages
    const both = {
      ...stored,
      packageUnit: 'bag',
      packageUnitNames: { en: 'bag', tw: '袋' },
    }
    // Then the same map, with spaces at the ends, is no change
    expect(
      changedStockSettings(both, {
        ...ADV,
        consumable: true,
        packageUnitNames: { en: 'bag ', tw: '袋' },
        consumeAmount: 1,
      }),
    ).toEqual({})
    // And a new TW unit is a change, with the EN unit kept
    expect(
      changedStockSettings(both, {
        ...ADV,
        consumable: true,
        packageUnitNames: { en: 'bag', tw: '包' },
        consumeAmount: 1,
      }),
    ).toEqual({ packageUnitNames: { en: 'bag', tw: '包' } })
  })

  it('sees a change of the tracked unit, the measurement unit and the amount per package', () => {
    // Given an item tracked in packages with no measurement settings
    // When the person tracks it in g, 500 g per package
    expect(
      changedStockSettings(stored, {
        ...ADV,
        consumable: true,
        packageUnitNames: {},
        consumeAmount: 1,
        targetUnit: 'measurement',
        measurementUnitNames: { en: 'g' },
        amountPerPackage: 500,
      }),
    ).toEqual({
      targetUnit: 'measurement',
      measurementUnitNames: { en: 'g' },
      amountPerPackage: 500,
    })
  })

  it('sees an emptied amount per package as a change to undefined, with the key present', () => {
    const changed = changedStockSettings(
      { ...stored, amountPerPackage: 500 },
      { ...ADV, consumable: true, packageUnitNames: {}, consumeAmount: 1 },
    )
    expect(Object.keys(changed)).toEqual(['amountPerPackage'])
    expect(changed.amountPerPackage).toBeUndefined()
  })

  it('reads a stored item with no expiration mode the way the Info tab does', () => {
    // Given an old row with days but no mode: it is in days-from-purchase
    // mode, so the same values are no change
    expect(
      Object.keys(
        changedStockSettings(
          { ...stored, estimatedDueDays: 7 },
          {
            ...ADV,
            consumable: true,
            packageUnitNames: {},
            consumeAmount: 1,
            expirationMode: 'days from purchase',
            estimatedDueDays: 7,
          },
        ),
      ),
    ).toEqual([])
  })

  it('counts the days only in days-from-purchase mode, so leaving that mode clears them', () => {
    // Given an item in days-from-purchase mode with 7 days
    const days = {
      ...stored,
      expirationMode: 'days from purchase' as const,
      estimatedDueDays: 7,
    }
    // When the person moves it to date mode (the days text is still 7)
    const changed = changedStockSettings(days, {
      ...ADV,
      consumable: true,
      packageUnitNames: {},
      consumeAmount: 1,
      expirationMode: 'date',
      estimatedDueDays: 7,
    })
    // Then the mode changes and the days are cleared, the key present
    expect(changed.expirationMode).toBe('date')
    expect(Object.keys(changed)).toContain('estimatedDueDays')
    expect(changed.estimatedDueDays).toBeUndefined()
  })

  it('treats a null number from GraphQL as none, so an untouched field is no change', () => {
    // A cloud item answers `null` for an empty amount, days or threshold,
    // though the type says `undefined`. Without care, `null !== undefined`
    // counts as a change, and every Update would send a setting.
    const fromCloud = {
      ...stored,
      amountPerPackage: null,
      estimatedDueDays: null,
      expirationThreshold: null,
    } as unknown as typeof stored
    // `Object.keys`, not `toEqual({})`: `toEqual` ignores a key whose value
    // is `undefined`, and such a key is exactly the change that would be sent
    expect(
      Object.keys(
        changedStockSettings(fromCloud, {
          ...ADV,
          consumable: true,
          packageUnitNames: {},
          consumeAmount: 1,
        }),
      ),
    ).toEqual([])
  })

  it('sees a new warning threshold', () => {
    expect(
      changedStockSettings(stored, {
        ...ADV,
        consumable: true,
        packageUnitNames: {},
        consumeAmount: 1,
        expirationThreshold: 3,
      }),
    ).toEqual({ expirationThreshold: 3 })
  })
})

describe('settingsToItemUpdates', () => {
  it('sends a changed package unit as its map, and the unit shown in the app language as the old field', () => {
    expect(
      settingsToItemUpdates(
        { packageUnitNames: { en: 'bag', tw: ' 袋 ' } },
        'tw',
      ),
    ).toEqual({
      updates: { packageUnit: '袋' },
      newNames: { packageUnitNames: { en: 'bag', tw: '袋' } },
    })
  })

  it('clears the old field with the key present when the map is empty', () => {
    const write = settingsToItemUpdates({ packageUnitNames: {} }, 'en')
    expect(Object.keys(write.updates)).toContain('packageUnit')
    expect(write.updates.packageUnit).toBeUndefined()
    expect(write.newNames).toEqual({ packageUnitNames: {} })
  })

  it('sends the advanced settings, the measurement unit as its map and as the old field', () => {
    const write = settingsToItemUpdates(
      {
        targetUnit: 'measurement',
        measurementUnitNames: { en: 'g ', tw: '克' },
        amountPerPackage: 500,
        expirationMode: 'days from purchase',
        estimatedDueDays: 7,
        expirationThreshold: 2,
      },
      'en',
    )
    expect(write).toEqual({
      updates: {
        targetUnit: 'measurement',
        measurementUnit: 'g',
        amountPerPackage: 500,
        expirationMode: 'days from purchase',
        estimatedDueDays: 7,
        expirationThreshold: 2,
      },
      newNames: { measurementUnitNames: { en: 'g', tw: '克' } },
    })
  })

  it('clears an emptied amount, days or threshold with the key present', () => {
    const write = settingsToItemUpdates(
      {
        amountPerPackage: undefined,
        estimatedDueDays: undefined,
        expirationThreshold: undefined,
        measurementUnitNames: {},
      },
      'en',
    )
    expect(Object.keys(write.updates).sort()).toEqual([
      'amountPerPackage',
      'estimatedDueDays',
      'expirationThreshold',
      'measurementUnit',
    ])
    expect(Object.values(write.updates).every((v) => v === undefined)).toBe(
      true,
    )
  })

  it('sends both maps when both units changed', () => {
    expect(
      settingsToItemUpdates(
        { packageUnitNames: { en: 'bag' }, measurementUnitNames: { en: 'g' } },
        'en',
      ).newNames,
    ).toEqual({
      packageUnitNames: { en: 'bag' },
      measurementUnitNames: { en: 'g' },
    })
  })

  it('sends no map when the package unit did not change', () => {
    expect(
      settingsToItemUpdates({ consumable: false, consumeAmount: 2 }, 'en'),
    ).toEqual({ updates: { consumable: false, consumeAmount: 2 } })
  })
})

describe('changedSettingGroups', () => {
  it('puts each changed field in its group, in form order, and leaves out an empty group', () => {
    expect(
      changedSettingGroups({ consumeAmount: 2, packageUnitNames: {} }),
    ).toEqual([
      {
        headingKey: 'items.form.stockSettingsHeading',
        fieldKeys: [
          'items.form.packageUnit.label',
          'items.form.consumeAmount.label',
        ],
      },
    ])
  })

  it('lists an emptied number, whose value is undefined', () => {
    expect(changedSettingGroups({ amountPerPackage: undefined })).toEqual([
      {
        headingKey: 'items.form.advancedStockSettingsHeading',
        fieldKeys: ['items.form.amountPerPackage.label'],
      },
    ])
  })
})

describe('unitToggleScale', () => {
  it('multiplies by the amount per package when the item moves to its measurement unit', () => {
    const scale = unitToggleScale({
      toMeasurement: true,
      amountPerPackage: 500,
      hasMeasurementUnit: true,
    })
    expect(scale?.(2)).toBe(1000)
  })

  it('divides, rounded to 3 places, when the item moves to packages', () => {
    const scale = unitToggleScale({
      toMeasurement: false,
      amountPerPackage: '300',
      hasMeasurementUnit: true,
    })
    expect(scale?.(100)).toBe(0.333)
  })

  it('is null with no measurement unit or no usable amount: nothing converts', () => {
    expect(
      unitToggleScale({
        toMeasurement: false,
        amountPerPackage: 500,
        hasMeasurementUnit: false,
      }),
    ).toBeNull()
    for (const amountPerPackage of ['', 0, -5, undefined]) {
      expect(
        unitToggleScale({
          toMeasurement: true,
          amountPerPackage,
          hasMeasurementUnit: true,
        }),
      ).toBeNull()
    }
  })
})

describe('consumeAmountStep', () => {
  it('is a tenth for an item tracked in packages, whatever its amount per package', () => {
    // The unit decides, not the number
    expect(
      consumeAmountStep({ targetUnit: 'package', amountPerPackage: '' }),
    ).toBe(0.1)
    expect(
      consumeAmountStep({ targetUnit: 'package', amountPerPackage: 500 }),
    ).toBe(0.1)
  })

  it('is a tenth of a package for a measured item with an amount per package', () => {
    expect(
      consumeAmountStep({ targetUnit: 'measurement', amountPerPackage: 500 }),
    ).toBe(50)
    // The typed text of the Info tab counts the same as a stored number
    expect(
      consumeAmountStep({ targetUnit: 'measurement', amountPerPackage: '500' }),
    ).toBe(50)
  })

  it('is cleaned of float noise', () => {
    // Plain JavaScript gives 0.35000000000000003 and 0.30000000000000004
    expect(
      consumeAmountStep({ targetUnit: 'measurement', amountPerPackage: 3.5 }),
    ).toBe(0.35)
    expect(
      consumeAmountStep({ targetUnit: 'measurement', amountPerPackage: 3 }),
    ).toBe(0.3)
  })

  it('is 1 for a measured item with no usable amount per package', () => {
    for (const amountPerPackage of ['', 0, -5, 'abc', undefined]) {
      expect(
        consumeAmountStep({ targetUnit: 'measurement', amountPerPackage }),
      ).toBe(1)
    }
  })
})

describe('stepConsumeAmount', () => {
  it('adds a step with no float noise', () => {
    expect(stepConsumeAmount(0.2, 0.1, 0.1)).toBe(0.3)
    expect(stepConsumeAmount(0.3, -0.1, 0.1)).toBe(0.2)
    expect(stepConsumeAmount(0, 0.1, 0.1)).toBe(0.1)
    // Plain JavaScript gives 1.0499999999999998
    expect(stepConsumeAmount(0.7, 0.35, 0.35)).toBe(1.05)
    expect(stepConsumeAmount(30, 50, 50)).toBe(80)
  })

  it('keeps every digit of a typed value', () => {
    // roundToStep(n, 0.1) would give 0.4 and 0.2 here
    expect(stepConsumeAmount(0.25, 0.1, 0.1)).toBe(0.35)
    expect(stepConsumeAmount(0.125, 0.1, 0.1)).toBe(0.225)
    expect(stepConsumeAmount(12.345, 0.35, 0.35)).toBe(12.695)
  })

  it('gives clean sums from an old stored value with float noise', () => {
    // Without cleaning the value first, these give 0.20000000000000004 and
    // 0.7000000000000001: the value's 16 or 17 places keep the noise
    expect(stepConsumeAmount(0.30000000000000004, -0.1, 0.1)).toBe(0.2)
    expect(stepConsumeAmount(0.6000000000000001, 0.1, 0.1)).toBe(0.7)
  })

  it('comes back to the stored value after + then −', () => {
    // Given a stored consume amount of 1
    const stored = {
      consumable: true,
      packageUnitNames: {},
      consumeAmount: 1,
    }

    // When the user presses + and then −
    const up = stepConsumeAmount(1, 0.1, 0.1)
    const back = stepConsumeAmount(up, -0.1, 0.1)

    // Then the value is exactly the stored one, so nothing changed
    expect(up).toBe(1.1)
    expect(back).toBe(1)
    expect(
      changedStockSettings(stored, {
        ...storedStockSettings(stored),
        consumeAmount: back,
      }),
    ).toEqual({})
  })

  it('shows no change after + then − on an old stored value with float noise', () => {
    // Given a value stored before the steps cleaned their sums
    const noisy = 0.30000000000000004
    const stored = {
      consumable: true,
      packageUnitNames: {},
      consumeAmount: noisy,
    }

    // When the user presses + and then −
    const up = stepConsumeAmount(noisy, 0.1, 0.1)
    const back = stepConsumeAmount(up, -0.1, 0.1)

    // Then the steps give clean numbers
    expect(up).toBe(0.4)
    expect(back).toBe(0.3)
    // And 0.3 is the stored value to 12 significant figures, so it is no
    // change the user could see
    expect(
      changedStockSettings(stored, {
        ...storedStockSettings(stored),
        consumeAmount: back,
      }),
    ).toEqual({})
  })

  it('still sees a real change of the last typed digit', () => {
    const stored = {
      consumable: true,
      packageUnitNames: {},
      consumeAmount: 0.3,
    }
    expect(
      changedStockSettings(stored, {
        ...storedStockSettings(stored),
        consumeAmount: 0.31,
      }),
    ).toEqual({ consumeAmount: 0.31 })
  })

  it("has a minimum of 0.01, the input's own min", () => {
    expect(CONSUME_AMOUNT_MIN).toBe(0.01)
  })
})

describe('recipe amounts after a consume amount change', () => {
  it('snaps to the new consume amount with no float noise', () => {
    // Math.round(3 / 1.1) * 1.1 is 3.3000000000000003 in JavaScript
    expect(calcNewDefault(3, 1.1)).toBe(3.3)
    expect(calcNewDefault(0, 1.1)).toBe(0)
  })

  it('snaps a unit switch to the new consume amount with no float noise', () => {
    // 3 packs of 1 kg in grams, consume amount 1.1 g: 2727 × 1.1 is
    // 2999.7000000000003 in JavaScript
    expect(calcRecipeDefaultAfterUnitSwitch(3, 1000, 'measurement', 1.1)).toBe(
      2999.7,
    )
  })
})

describe('switchedToUnitOf', () => {
  it('names the measurement unit for an item tracked in it', () => {
    expect(
      switchedToUnitOf({
        targetUnit: 'measurement',
        shownMeasurementUnit: 'ml',
        shownPackageUnit: 'bottle',
        defaultPackageUnit: 'pack',
      }),
    ).toBe('ml')
  })

  it('names the package unit for an item tracked in packages', () => {
    expect(
      switchedToUnitOf({
        targetUnit: 'package',
        shownMeasurementUnit: 'ml',
        shownPackageUnit: 'bottle',
        defaultPackageUnit: 'pack',
      }),
    ).toBe('bottle')
  })

  it('names the translated default package unit when the package unit is empty', () => {
    expect(
      switchedToUnitOf({
        targetUnit: 'package',
        shownMeasurementUnit: '',
        shownPackageUnit: '',
        defaultPackageUnit: '包',
      }),
    ).toBe('包')
  })
})

// The editable conversion table (shelf design C29, C30, C33; plan PR E,
// task E.1).
describe('the editable conversion table', () => {
  // Consumable goes off: two locations convert. The office row is a viewer's
  // in the locked tests below.
  const nonConsumablePlan: ItemSettingsPlan = {
    adjustments: [],
    conversions: [
      {
        locationId: 'loc-home',
        locationName: 'Home',
        before: {
          unpackedQuantity: 0.5,
          targetQuantity: 2.5,
          refillThreshold: 1.2,
        },
        after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 2 },
      },
      {
        locationId: 'loc-office',
        locationName: 'Office',
        before: {
          unpackedQuantity: 0.3,
          targetQuantity: 1,
          refillThreshold: 0.5,
        },
        after: { unpackedQuantity: 0, targetQuantity: 1, refillThreshold: 1 },
      },
    ],
    toNonConsumable: true,
    removedFromRecipes: 0,
  }

  // A plain unit switch: packs to grams. Decimals are valid here.
  const unitSwitchPlan: ItemSettingsPlan = {
    adjustments: [],
    conversions: [
      {
        locationId: 'loc-home',
        locationName: 'Home',
        before: {
          unpackedQuantity: 0.5,
          targetQuantity: 2,
          refillThreshold: 1,
        },
        after: {
          unpackedQuantity: 250,
          targetQuantity: 1000,
          refillThreshold: 500,
        },
      },
    ],
    toNonConsumable: false,
    removedFromRecipes: 0,
  }

  describe('editsFromPlan', () => {
    it('fills each field with the suggested value as text', () => {
      expect(editsFromPlan(nonConsumablePlan)).toEqual({
        'loc-home': { targetQuantity: '3', refillThreshold: '2' },
        'loc-office': { targetQuantity: '1', refillThreshold: '1' },
      })
    })

    it('gives no edits for a plain unit switch', () => {
      expect(editsFromPlan(unitSwitchPlan)).toEqual({})
    })
  })

  describe('conversionEditErrors', () => {
    function errorsFor(text: string) {
      const edits = {
        ...editsFromPlan(nonConsumablePlan),
        'loc-home': { targetQuantity: text, refillThreshold: '2' },
      }
      return conversionEditErrors(nonConsumablePlan, edits)
    }

    it.each([
      ['', 'empty'],
      ['-1', 'negative'],
      ['1.5', 'not whole'],
      ['abc', 'not a number'],
      ['  ', 'only spaces'],
    ])('refuses %j (%s)', (text) => {
      expect(errorsFor(text)).toEqual({
        'loc-home': { targetQuantity: 'wholeNumber' },
      })
    })

    it.each([['0'], ['3'], [' 4 ']])('accepts %j', (text) => {
      expect(errorsFor(text)).toEqual({})
    })

    it('names the refill field on its own', () => {
      const edits = {
        ...editsFromPlan(nonConsumablePlan),
        'loc-office': { targetQuantity: '1', refillThreshold: '0.5' },
      }
      expect(conversionEditErrors(nonConsumablePlan, edits)).toEqual({
        'loc-office': { refillThreshold: 'wholeNumber' },
      })
    })

    it('checks a missing edit as the suggested value, which is valid', () => {
      expect(conversionEditErrors(nonConsumablePlan, {})).toEqual({})
    })

    it('gives no errors for a plain unit switch, whatever the edits say', () => {
      expect(
        conversionEditErrors(unitSwitchPlan, {
          'loc-home': { targetQuantity: '1.5', refillThreshold: '' },
        }),
      ).toEqual({})
    })
  })

  describe('conversionsWithEdits', () => {
    it('replaces only the target and the refill with the edited numbers', () => {
      const edits = {
        'loc-home': { targetQuantity: '5', refillThreshold: '4' },
      }
      expect(conversionsWithEdits(nonConsumablePlan, edits)).toEqual([
        {
          ...nonConsumablePlan.conversions[0],
          // Unpacked stays as planned (0); only the two fields move.
          after: { unpackedQuantity: 0, targetQuantity: 5, refillThreshold: 4 },
        },
        // A row with no edit keeps its planned values.
        nonConsumablePlan.conversions[1],
      ])
    })

    it('keeps a plain unit switch as planned, whatever the edits say', () => {
      expect(
        conversionsWithEdits(unitSwitchPlan, {
          'loc-home': { targetQuantity: '7', refillThreshold: '7' },
        }),
      ).toEqual(unitSwitchPlan.conversions)
    })

    it('does not change the plan it was given', () => {
      conversionsWithEdits(nonConsumablePlan, {
        'loc-home': { targetQuantity: '9', refillThreshold: '9' },
      })
      expect(nonConsumablePlan.conversions[0]?.after.targetQuantity).toBe(3)
    })
  })

  describe('lockedConversionLocations', () => {
    it('lists only rows of the plan the person may not write', () => {
      // Given a viewer at the office AND at a cabin that has no conversion
      const viewerAt = new Set(['loc-office', 'loc-cabin'])
      const canEditLocation = (id: string) => !viewerAt.has(id)

      // Then only the office is locked: the cabin's row does not change
      expect(
        lockedConversionLocations(nonConsumablePlan, canEditLocation),
      ).toEqual(['loc-office'])
    })

    it('lists nothing when every row may be written', () => {
      expect(lockedConversionLocations(nonConsumablePlan, () => true)).toEqual(
        [],
      )
    })
  })

  describe('conversionEditState', () => {
    it('is not blocked when every row may be written and every field is whole', () => {
      expect(
        conversionEditState(
          nonConsumablePlan,
          editsFromPlan(nonConsumablePlan),
          () => true,
        ),
      ).toEqual({
        lockedLocationIds: [],
        lockedReason: null,
        errors: {},
        blocked: false,
      })
    })

    it('is blocked by a row the person may not write', () => {
      const state = conversionEditState(
        nonConsumablePlan,
        editsFromPlan(nonConsumablePlan),
        (id) => id !== 'loc-office',
      )
      expect(state.lockedLocationIds).toEqual(['loc-office'])
      expect(state.lockedReason).toBe('viewOnly')
      expect(state.blocked).toBe(true)
    })

    // While the location roles load, `canEditLocation` is false everywhere.
    // That is not "view only": the row says the data is loading, or that it
    // could not be read. The save stays off either way.
    it.each([
      ['loading', 'loading'],
      ['failed', 'readFailed'],
    ] as const)('names the reason when the roles are %s', (roles, reason) => {
      const state = conversionEditState(
        nonConsumablePlan,
        editsFromPlan(nonConsumablePlan),
        () => false,
        { locationRoles: roles },
      )
      expect(state.lockedLocationIds).toEqual(['loc-home', 'loc-office'])
      expect(state.lockedReason).toBe(reason)
      expect(state.blocked).toBe(true)
    })

    it('is blocked by a field that is not whole', () => {
      const state = conversionEditState(
        nonConsumablePlan,
        {
          ...editsFromPlan(nonConsumablePlan),
          'loc-home': { targetQuantity: '1.5', refillThreshold: '2' },
        },
        () => true,
      )
      expect(state.errors).toEqual({
        'loc-home': { targetQuantity: 'wholeNumber' },
      })
      expect(state.blocked).toBe(true)
    })

    it('ignores the fields of a read-only row', () => {
      // A row the caller shows as text (the quick edit's active row) cannot
      // be edited, so its stale edit text must not block the save
      const state = conversionEditState(
        nonConsumablePlan,
        {
          ...editsFromPlan(nonConsumablePlan),
          'loc-home': { targetQuantity: '', refillThreshold: '2' },
        },
        () => true,
        { readOnlyLocationIds: ['loc-home'] },
      )
      expect(state).toEqual({
        lockedLocationIds: [],
        lockedReason: null,
        errors: {},
        blocked: false,
      })
    })
  })
})

describe('reseedEdits', () => {
  const seed = {
    home: { targetQuantity: '3', refillThreshold: '1' },
    office: { targetQuantity: '2', refillThreshold: '0' },
  }
  const fresh = {
    home: { targetQuantity: '6', refillThreshold: '2' },
    office: { targetQuantity: '5', refillThreshold: '1' },
  }

  it('moves every field the person has not changed to the new suggestion', () => {
    expect(reseedEdits(seed, seed, fresh)).toEqual(fresh)
  })

  it('keeps a field the person changed, and moves the other fields', () => {
    const edits = {
      ...seed,
      home: { targetQuantity: '7', refillThreshold: '1' },
    }
    expect(reseedEdits(edits, seed, fresh)).toEqual({
      home: { targetQuantity: '7', refillThreshold: '2' },
      office: { targetQuantity: '5', refillThreshold: '1' },
    })
  })

  it('adds a new location and drops one that left the plan', () => {
    const suggested = {
      home: fresh.home,
      shed: { targetQuantity: '4', refillThreshold: '0' },
    }
    expect(reseedEdits(seed, seed, suggested)).toEqual(suggested)
  })
})

describe('amountsInTrackedUnit', () => {
  const stored = {
    unpackedQuantity: 0.5,
    targetQuantity: 2,
    refillThreshold: 1,
    consumeAmount: 0.1,
  }
  const settings = {
    storedUnit: 'package' as const,
    amountPerPackage: '500',
    hasMeasurementUnit: true,
  }

  it('converts the stored amounts with the package size it is given', () => {
    expect(
      amountsInTrackedUnit(stored, { ...settings, targetUnit: 'measurement' }),
    ).toEqual({
      unpackedQuantity: 250,
      targetQuantity: 1000,
      refillThreshold: 500,
      consumeAmount: 50,
    })
  })

  it('gives the stored amounts back exactly for the stored unit', () => {
    expect(
      amountsInTrackedUnit(stored, { ...settings, targetUnit: 'package' }),
    ).toBe(stored)
  })

  it('gives the stored amounts while there is no package size or no unit', () => {
    expect(
      amountsInTrackedUnit(stored, {
        ...settings,
        targetUnit: 'measurement',
        amountPerPackage: '',
      }),
    ).toBe(stored)
    expect(
      amountsInTrackedUnit(stored, {
        ...settings,
        targetUnit: 'measurement',
        hasMeasurementUnit: false,
      }),
    ).toBe(stored)
  })
})
