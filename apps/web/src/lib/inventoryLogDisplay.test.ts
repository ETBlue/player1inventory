import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import {
  formatLogDelta,
  formatLogNumber,
  formatLogTime,
  type LogNameLookup,
  logAmountsOf,
  logKindOf,
  logLabelOf,
  logUnitOf,
  noVendorNamesOf,
} from '@/lib/inventoryLogDisplay'
import { stockCountChange } from '@/types'

const en = i18n.getFixedT('en')
const tw = i18n.getFixedT('tw')
const NO_VENDOR = noVendorNamesOf(i18n)

// Current names: vendor `v-costco` was renamed, recipe `r-bread` was renamed.
// `v-gone` and `r-gone` were deleted.
const NAMES: LogNameLookup = {
  vendorName: (id) => (id === 'v-costco' ? 'Costco Wholesale' : undefined),
  recipeName: (id) => (id === 'r-bread' ? 'Sourdough' : undefined),
  // `loc-bag` was renamed; `loc-gone` was deleted
  locationName: (id) => (id === 'loc-bag' ? 'Go bag (Dad)' : undefined),
}

// 500 g per bag, tracked in grams.
const FLOUR = { targetUnit: 'measurement' as const, amountPerPackage: 500 }
// Its units as the screen shows them (`useUnitName`)
const FLOUR_UNITS = { measurementLabel: 'g', packageLabel: 'bag' }
// Tracked in bottles.
const JUICE = { targetUnit: 'package' as const }
const JUICE_UNITS = { measurementLabel: '', packageLabel: 'bottle' }

describe('the kind of a log row', () => {
  it.each([
    ['purchase', 'purchase'],
    ['shopping.log.purchasedAt', 'purchase'],
    ['cooking', 'cooking'],
    ['cooking.log.consumedVia', 'cooking'],
    ['cooking.log.consumedViaRecipe', 'cooking'],
    ['stockCount', 'stockCount'],
    ['move', 'move'],
    ['log.purchased', null],
    [undefined, null],
  ])('logKey %s is %s', (logKey, kind) => {
    expect(logKindOf(logKey === undefined ? {} : { logKey })).toBe(kind)
  })
})

describe('the unit and the amounts of a log row', () => {
  it('an item tracked in measurement shows grams; one tracked in packages its package unit', () => {
    expect(logUnitOf(FLOUR, FLOUR_UNITS)).toEqual({
      unit: 'g',
      perPackage: 500,
    })
    expect(logUnitOf(JUICE, JUICE_UNITS)).toEqual({
      unit: 'bottle',
      perPackage: 1,
    })
  })

  it('an item set to measurement but with no amountPerPackage falls back to packages, as consumeItem does', () => {
    expect(
      logUnitOf(
        { targetUnit: 'measurement' },
        { measurementLabel: 'g', packageLabel: 'bag' },
      ),
    ).toEqual({ unit: 'bag', perPackage: 1 })
  })

  it('user sees a stock count stored in packs converted to grams', () => {
    // Stored: −0.06 packs, 0.94 packs after
    const amounts = logAmountsOf(
      { logKey: 'stockCount', delta: -0.06, quantity: 0.94 },
      FLOUR,
      FLOUR_UNITS,
    )
    expect(formatLogDelta(amounts.delta, amounts.unit)).toBe('−30 g')
    expect(formatLogNumber(amounts.quantity)).toBe('470')
  })

  it('user sees a purchase stored in packs converted to grams', () => {
    const amounts = logAmountsOf(
      { logKey: 'purchase', delta: 2, quantity: 3 },
      FLOUR,
      FLOUR_UNITS,
    )
    expect(formatLogDelta(amounts.delta, amounts.unit)).toBe('+1000 g')
    expect(formatLogNumber(amounts.quantity)).toBe('1500')
  })

  it('user sees a cook as stored, because its delta is already in grams; only the total is converted', () => {
    const amounts = logAmountsOf(
      { logKey: 'cooking', delta: -200, quantity: 2.6 },
      FLOUR,
      FLOUR_UNITS,
    )
    expect(formatLogDelta(amounts.delta, amounts.unit)).toBe('−200 g')
    expect(formatLogNumber(amounts.quantity)).toBe('1300')
  })

  it('an old cooking row is read the same way as a new one', () => {
    const amounts = logAmountsOf(
      { logKey: 'cooking.log.consumedVia', delta: -200, quantity: 2.6 },
      FLOUR,
      FLOUR_UNITS,
    )
    expect(amounts.delta).toBe(-200)
  })

  it('an item tracked in packages is not converted at all', () => {
    const amounts = logAmountsOf(
      { logKey: 'stockCount', delta: 3, quantity: 5 },
      JUICE,
      JUICE_UNITS,
    )
    expect(formatLogDelta(amounts.delta, amounts.unit)).toBe('+3 bottle')
    expect(formatLogNumber(amounts.quantity)).toBe('5')
  })
})

describe('number formatting', () => {
  it.each([
    [3, '3'],
    [1.94, '1.94'],
    [0.333333, '0.33'],
    [469.99999999, '470'],
    [-0.001, '0'],
  ])('%s shows as %s', (n, text) => {
    expect(formatLogNumber(n)).toBe(text)
  })
})

describe('the label of a log row, in English', () => {
  const label = (log: Parameters<typeof logLabelOf>[0]) =>
    logLabelOf(log, en, NAMES, NO_VENDOR, 'en')

  it('user sees the CURRENT vendor name when the vendor still exists', () => {
    expect(
      label({
        logKey: 'purchase',
        logParams: { vendorId: 'v-costco', vendorName: 'Costco' },
      }),
    ).toBe('Bought at Costco Wholesale')
  })

  it('user sees the stored name of a deleted vendor', () => {
    expect(
      label({
        logKey: 'purchase',
        logParams: { vendorId: 'v-gone', vendorName: 'Old Market' },
      }),
    ).toBe('Bought at Old Market')
  })

  it('user sees "Bought" for the no-vendor cart', () => {
    expect(
      label({
        logKey: 'purchase',
        logParams: { vendorId: null, vendorName: null },
      }),
    ).toBe('Bought')
  })

  it('user sees current recipe names, then stored names, joined', () => {
    expect(
      label({
        logKey: 'cooking',
        logParams: {
          recipes: [
            { id: 'r-bread', name: 'Bread' },
            { id: 'r-gone', name: 'Pizza' },
          ],
        },
      }),
    ).toBe('Used in Sourdough, Pizza')
  })

  it('user sees "Used in cooking" for a cook with no recipe', () => {
    expect(label({ logKey: 'cooking', logParams: { recipes: [] } })).toBe(
      'Used in cooking',
    )
  })

  it('user sees "Stock count" for a stock count row', () => {
    expect(label({ logKey: 'stockCount' })).toBe('Stock count')
  })

  it('an old purchase row shows its stored vendor name', () => {
    expect(
      label({
        logKey: 'shopping.log.purchasedAt',
        logParams: { vendor: 'Costco' },
      }),
    ).toBe('Bought at Costco')
  })

  it('an old no-vendor purchase row, in either language, shows "Bought"', () => {
    // 未指定廠商 is the TW text before 2026-12-03, when vendor became 供應商.
    // Rows saved before that date still hold it.
    for (const noVendor of [
      en('shopping.noVendor'),
      tw('shopping.noVendor'),
      '未指定廠商',
    ]) {
      expect(
        label({
          logKey: 'shopping.log.purchasedAt',
          logParams: { vendor: noVendor },
        }),
      ).toBe('Bought')
    }
  })

  it('old cooking rows show their stored recipe string, or "Used in cooking"', () => {
    expect(
      label({
        logKey: 'cooking.log.consumedVia',
        logParams: { recipes: 'Curry, Soup' },
      }),
    ).toBe('Used in Curry, Soup')
    expect(label({ logKey: 'cooking.log.consumedViaRecipe' })).toBe(
      'Used in cooking',
    )
  })

  it('a row with only a note shows the note', () => {
    expect(label({ note: 'Bought at Costco' })).toBe('Bought at Costco')
  })

  it('an unknown key never shows the raw key', () => {
    expect(label({ logKey: 'log.purchased' })).toBeNull()
    expect(label({ logKey: 'log.purchased', note: 'Bought' })).toBe('Bought')
  })
})

describe('the label of a log row, in Taiwanese Mandarin', () => {
  const label = (log: Parameters<typeof logLabelOf>[0]) =>
    logLabelOf(log, tw, NAMES, NO_VENDOR, 'tw')

  it('user reads every kind in TW Mandarin', () => {
    expect(
      label({
        logKey: 'purchase',
        logParams: { vendorId: 'v-costco', vendorName: 'Costco' },
      }),
    ).toBe('在 Costco Wholesale 購買')
    expect(
      label({
        logKey: 'purchase',
        logParams: { vendorId: null, vendorName: null },
      }),
    ).toBe('購買')
    expect(
      label({
        logKey: 'cooking',
        logParams: {
          recipes: [
            { id: 'r-bread', name: 'Bread' },
            { id: 'r-gone', name: 'Pizza' },
          ],
        },
      }),
    ).toBe('用於 Sourdough、Pizza')
    expect(label({ logKey: 'cooking', logParams: { recipes: [] } })).toBe(
      '烹飪使用',
    )
    expect(label({ logKey: 'stockCount' })).toBe('盤點')
  })

  it('an English old row is read in TW Mandarin too, because the row stores data', () => {
    expect(
      label({
        logKey: 'shopping.log.purchasedAt',
        logParams: { vendor: 'No vendor' },
      }),
    ).toBe('購買')
  })
})

// Catalog names (plan task W.6): a new log row keeps the whole name map of
// the vendor or recipe (`vendorNames`, `recipes[].names`) beside the old
// single name (`vendorName`, `recipes[].name`), which holds the name the
// screen showed. A DELETED vendor or recipe shows the map in the reader's
// language. One that still exists shows its current name.
describe('the label of a log row, with a names snapshot', () => {
  const enLabel = (log: Parameters<typeof logLabelOf>[0]) =>
    logLabelOf(log, en, NAMES, NO_VENDOR, 'en')
  const twLabel = (log: Parameters<typeof logLabelOf>[0]) =>
    logLabelOf(log, tw, NAMES, NO_VENDOR, 'tw')

  // A TW user bought at the vendor; the screen showed the TW name.
  const deletedVendorLog = {
    logKey: 'purchase',
    logParams: {
      vendorId: 'v-gone',
      vendorName: '老市場',
      vendorNames: { en: 'Old Market', tw: '老市場' },
    },
  }

  it('user sees a deleted vendor in their own language', () => {
    expect(enLabel(deletedVendorLog)).toBe('Bought at Old Market')
    expect(twLabel(deletedVendorLog)).toBe('在 老市場 購買')
  })

  it('user sees an old log of a deleted vendor (no names map) by its stored name', () => {
    const old = {
      logKey: 'purchase',
      logParams: { vendorId: 'v-gone', vendorName: 'Old Market' },
    }
    expect(twLabel(old)).toBe('在 Old Market 購買')
    expect(enLabel(old)).toBe('Bought at Old Market')
  })

  it('a names map with no usable name falls back to the stored name', () => {
    for (const vendorNames of [{}, { fr: 'Marché' }, 'Old Market', null]) {
      expect(
        enLabel({
          logKey: 'purchase',
          logParams: { vendorId: 'v-gone', vendorName: '老市場', vendorNames },
        }),
      ).toBe('Bought at 老市場')
    }
  })

  it('user sees the CURRENT name of a vendor that still exists, not the snapshot', () => {
    expect(
      twLabel({
        logKey: 'purchase',
        logParams: {
          vendorId: 'v-costco',
          vendorName: '好市多',
          vendorNames: { en: 'Costco', tw: '好市多' },
        },
      }),
    ).toBe('在 Costco Wholesale 購買')
  })

  it('user sees the no-vendor cart as "Bought" with a null names map', () => {
    expect(
      twLabel({
        logKey: 'purchase',
        logParams: { vendorId: null, vendorName: null, vendorNames: null },
      }),
    ).toBe('購買')
  })

  it('user sees a deleted recipe in their own language, and an existing one by its current name', () => {
    const log = {
      logKey: 'cooking',
      logParams: {
        recipes: [
          { id: 'r-bread', name: '麵包', names: { en: 'Bread', tw: '麵包' } },
          { id: 'r-gone', name: '披薩', names: { en: 'Pizza', tw: '披薩' } },
          { id: 'r-old', name: 'Soup' },
        ],
      },
    }
    expect(enLabel(log)).toBe('Used in Sourdough, Pizza, Soup')
    expect(twLabel(log)).toBe('用於 Sourdough、披薩、Soup')
  })
})

describe('the date, weekday and time of a log row', () => {
  const when = new Date(2026, 10, 25, 14, 30)

  it('English: Wed, Nov 25, 2026 · 14:30', () => {
    expect(formatLogTime(when, 'en', en)).toBe('Wed, Nov 25, 2026 · 14:30')
  })

  it('Taiwanese Mandarin: 2026/11/25（週三）14:30', () => {
    expect(formatLogTime(when, 'tw', tw)).toBe('2026/11/25（週三）14:30')
  })
})

// `stockCountChange` lives in `@p1i/types`, which has no test runner, and
// both the server's `upsertItemStock` and local `updateItem` call it.
describe('stockCountChange', () => {
  it('a change of the packed total gives the delta and the new total', () => {
    expect(
      stockCountChange(
        { packedQuantity: 2, unpackedQuantity: 0 },
        { packedQuantity: 5, unpackedQuantity: 0 },
        null,
      ),
    ).toEqual({ delta: 3, quantity: 5 })
  })

  it('a missing old row counts as 0', () => {
    expect(
      stockCountChange(
        undefined,
        { packedQuantity: 2, unpackedQuantity: 0 },
        null,
      ),
    ).toEqual({ delta: 2, quantity: 2 })
  })

  it('unpacked grams count as a fraction of a pack', () => {
    const change = stockCountChange(
      { packedQuantity: 1, unpackedQuantity: 0 },
      { packedQuantity: 0, unpackedQuantity: 470 },
      500,
    )
    expect(change?.delta).toBeCloseTo(-0.06, 9)
    expect(change?.quantity).toBeCloseTo(0.94, 9)
  })

  it('opening a pack keeps the total, so there is no change', () => {
    expect(
      stockCountChange(
        { packedQuantity: 2, unpackedQuantity: 0 },
        { packedQuantity: 1, unpackedQuantity: 500 },
        500,
      ),
    ).toBeNull()
  })
})

describe('the label of a move row (move stock M2.3)', () => {
  it('user sees where the stock went, with the location name of today', () => {
    expect(
      logLabelOf(
        {
          logKey: 'move',
          logParams: { toLocationId: 'loc-bag', toLocationName: 'Go bag' },
        },
        en,
        NAMES,
        NO_VENDOR,
        'en',
      ),
    ).toBe('Moved to Go bag (Dad)')
  })

  it('user sees where the stock came from, with the stored name of a deleted location', () => {
    expect(
      logLabelOf(
        {
          logKey: 'move',
          logParams: { fromLocationId: 'loc-gone', fromLocationName: 'Car' },
        },
        en,
        NAMES,
        NO_VENDOR,
        'en',
      ),
    ).toBe('Moved from Car')
  })

  it('user reads the move labels in TW Mandarin', () => {
    expect(
      logLabelOf(
        {
          logKey: 'move',
          logParams: { toLocationId: 'loc-gone', toLocationName: 'Car' },
        },
        tw,
        NAMES,
        NO_VENDOR,
        'tw',
      ),
    ).toBe('移到Car')
    expect(
      logLabelOf(
        {
          logKey: 'move',
          logParams: { fromLocationId: 'loc-bag', fromLocationName: 'Go bag' },
        },
        tw,
        NAMES,
        NO_VENDOR,
        'tw',
      ),
    ).toBe('從Go bag (Dad)移來')
  })

  it('a move amount is in packages, converted to the tracking unit', () => {
    expect(
      logAmountsOf(
        { logKey: 'move', delta: -2, quantity: 3 },
        FLOUR,
        FLOUR_UNITS,
      ),
    ).toEqual({ delta: -1000, quantity: 1500, unit: 'g' })
  })
})
