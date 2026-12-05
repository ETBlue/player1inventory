import { describe, expect, it } from 'vitest'
import { type BulkItem, unpackedAllowed } from '@/lib/bulkItemEdit'
import { rowUnitNames } from '@/lib/catalogNameRows'
import { filterItemsByConsumable } from '@/lib/filterUtils'
import {
  ALL_TRACKING_UNITS,
  filterItemsByTrackingUnit,
  fitsUnit,
  measurementUnitOptions,
  type TrackingUnitFilter,
  trackingUnitFromParam,
  trackingUnitParam,
} from '@/lib/trackingUnitFilter'
import { type Item, type LocalizedNames, sameTrackingUnit } from '@/types'

// A pantry row: an item joined with its stock, as the list filters it and
// as it hands it to Bulk edit.
type Row = BulkItem & Item

function item(id: string, extra: Partial<Row> = {}): Row {
  return {
    id,
    tagIds: [],
    createdAt: new Date(0),
    updatedAt: new Date(0),
    name: id,
    targetUnit: 'package',
    consumeAmount: 1,
    packageUnitNames: { en: 'bag' },
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    isActive: true,
    consumable: true,
    ...extra,
  }
}

function measured(
  id: string,
  names: LocalizedNames | undefined,
  extra: Partial<Row> = {},
): Row {
  return item(id, {
    targetUnit: 'measurement',
    ...(names !== undefined ? { measurementUnitNames: names } : {}),
    ...extra,
  })
}

const measurement = (unit: LocalizedNames): TrackingUnitFilter => ({
  kind: 'measurement',
  unit,
})

const ids = (items: { id: string }[]) => items.map((i) => i.id)

// One list with every case the filter must tell apart.
const LIST: Row[] = [
  item('bag'),
  // An old local row with no targetUnit: read as packages
  item('old', { targetUnit: undefined as unknown as 'package' }),
  measured('g-en', { en: 'g' }),
  measured('g-both', { en: 'G ', tw: '克' }),
  measured('g-other-tw', { en: 'g', tw: '公克' }),
  measured('ke-tw', { tw: '克' }),
  measured('ml', { en: 'ml', tw: '毫升' }),
  // A row from before the name maps: only the old single field
  item('legacy-ml', { targetUnit: 'measurement', measurementUnit: 'ML' }),
  // A measurement item with no unit name at all
  measured('nameless', {}),
]

describe('filterItemsByTrackingUnit', () => {
  it('All keeps every item', () => {
    expect(filterItemsByTrackingUnit(LIST, ALL_TRACKING_UNITS)).toBe(LIST)
  })

  it('Packages keeps package items, and items with no targetUnit', () => {
    expect(ids(filterItemsByTrackingUnit(LIST, { kind: 'package' }))).toEqual([
      'bag',
      'old',
    ])
  })

  it('a unit keeps the items written with the same names, in any case', () => {
    expect(
      ids(filterItemsByTrackingUnit(LIST, measurement({ en: 'g', tw: '克' }))),
    ).toEqual(['g-en', 'g-both'])
    expect(
      ids(
        filterItemsByTrackingUnit(LIST, measurement({ en: 'ml', tw: '毫升' })),
      ),
    ).toEqual(['ml', 'legacy-ml'])
  })

  it('a unit never keeps an item that names it in another language only', () => {
    // { tw: '克' } shares no language with { en: 'g' }, so sameTrackingUnit
    // could not say the two are one unit.
    expect(
      ids(filterItemsByTrackingUnit(LIST, measurement({ en: 'g', tw: '克' }))),
    ).not.toContain('ke-tw')
    expect(
      ids(filterItemsByTrackingUnit(LIST, measurement({ tw: '克' }))),
    ).toEqual(['ke-tw'])
  })

  it('a one-language unit keeps no item with a second name', () => {
    // { en: 'g' } as the filter: 'g-both' and 'g-other-tw' each agree with
    // it, but not with each other, so neither may come back.
    expect(
      ids(filterItemsByTrackingUnit(LIST, measurement({ en: 'g' }))),
    ).toEqual(['g-en'])
  })
})

describe('fitsUnit', () => {
  it('needs the anchor language and no extra language', () => {
    expect(fitsUnit({ en: 'g' }, { en: 'g', tw: '克' })).toBe(true)
    expect(fitsUnit({ tw: '克' }, { en: 'g', tw: '克' })).toBe(false)
    expect(fitsUnit({ en: 'g', tw: '克' }, { en: 'g' })).toBe(false)
    expect(fitsUnit({ en: 'g', tw: '公克' }, { en: 'g', tw: '克' })).toBe(false)
    expect(fitsUnit({}, { en: 'g' })).toBe(false)
    expect(fitsUnit(undefined, { en: 'g' })).toBe(false)
  })
})

describe('measurementUnitOptions', () => {
  it('lists only the units in use, one option for each unit', () => {
    const options = measurementUnitOptions(LIST)
    expect(options.map((o) => o.unit)).toEqual([
      { en: 'g', tw: '克' },
      { en: 'g', tw: '公克' },
      { tw: '克' },
      { en: 'ml', tw: '毫升' },
    ])
    // The label keeps the case an item wrote
    expect(options[0]?.names).toEqual({ en: 'G', tw: '克' })
  })

  it('lists nothing for package items or for items with no unit name', () => {
    expect(
      measurementUnitOptions([
        item('a'),
        measured('b', {}),
        measured('c', undefined),
      ]),
    ).toEqual([])
  })

  it('joins a one-language unit into the option that also has its other name', () => {
    const options = measurementUnitOptions([
      measured('a', { en: 'kg' }),
      measured('b', { en: 'KG', tw: '公斤' }),
    ])
    expect(options.map((o) => o.unit)).toEqual([{ en: 'kg', tw: '公斤' }])
    expect(
      ids(
        filterItemsByTrackingUnit(
          [
            measured('a', { en: 'kg' }),
            measured('b', { en: 'KG', tw: '公斤' }),
          ],
          measurement(options[0]?.unit ?? {}),
        ),
      ),
    ).toEqual(['a', 'b'])
  })

  it('every item is in an option, and every option gives one tracking unit', () => {
    const options = measurementUnitOptions(LIST)
    const choices: TrackingUnitFilter[] = [
      { kind: 'package' },
      ...options.map((o) => measurement(o.unit)),
    ]
    for (const choice of choices) {
      const kept = filterItemsByTrackingUnit(LIST, choice)
      expect(kept.length).toBeGreaterThan(0)
      expect(
        sameTrackingUnit(
          kept.map((i) => ({
            targetUnit: i.targetUnit,
            measurementUnitNames: rowUnitNames(i, 'measurementUnit'),
          })),
        ),
      ).toBe(true)
    }
    const covered = new Set(
      choices.flatMap((c) => ids(filterItemsByTrackingUnit(LIST, c))),
    )
    // Only the item with no unit name is in no choice
    expect(ids(LIST).filter((id) => !covered.has(id))).toEqual(['nameless'])
  })
})

describe('the owner goal: Consumable + one unit lets Bulk edit show Unpacked', () => {
  const pantry = [
    ...LIST,
    measured('not-consumable-g', { en: 'g' }, { consumable: false }),
  ]

  it('mixed units hide Unpacked; one unit shows it', () => {
    const consumable = filterItemsByConsumable(pantry, 'consumable')
    // The owner's report: all consumable items, mixed units
    expect(unpackedAllowed(consumable)).toBe(false)

    const options = measurementUnitOptions(consumable)
    for (const choice of [
      { kind: 'package' } as TrackingUnitFilter,
      ...options.map((o) => measurement(o.unit)),
    ]) {
      const selected = filterItemsByTrackingUnit(consumable, choice)
      expect(selected.length).toBeGreaterThan(0)
      expect(unpackedAllowed(selected)).toBe(true)
    }
  })
})

describe('the URL value', () => {
  it('round-trips every choice', () => {
    const choices: TrackingUnitFilter[] = [
      { kind: 'package' },
      measurement({ en: 'g' }),
      measurement({ tw: '克' }),
      measurement({ en: 'g', tw: '克' }),
      // Characters the format uses itself
      measurement({ en: 'a:b|c%d' }),
    ]
    for (const choice of choices) {
      const param = trackingUnitParam(choice)
      expect(param).not.toBeNull()
      expect(trackingUnitFromParam(param)).toEqual(choice)
    }
    expect(trackingUnitParam(ALL_TRACKING_UNITS)).toBeNull()
  })

  it('writes a stable value that does not depend on the app language', () => {
    expect(trackingUnitParam(measurement({ en: 'g', tw: '克' }))).toBe(
      'en:g|tw:克',
    )
    expect(trackingUnitParam({ kind: 'package' })).toBe('package')
  })

  it('reads a broken value as All', () => {
    for (const bad of [
      null,
      '',
      'packages',
      'fr:g',
      'en',
      ':g',
      'en:',
      'en:g|en:h',
      'en:%E0%A4%A',
    ]) {
      expect(trackingUnitFromParam(bad)).toEqual(ALL_TRACKING_UNITS)
    }
  })

  it('reads a value in any case as the lower-case unit', () => {
    expect(trackingUnitFromParam('en:G')).toEqual(measurement({ en: 'g' }))
  })
})
