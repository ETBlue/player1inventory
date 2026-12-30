import { describe, expect, it } from 'vitest'
import { templateItems } from '@/data/template'
import type { TemplateItem } from '@/data/template/types'
import {
  canMakePackSubLocation,
  defaultPackParent,
  PACK_LOCATION_WARNINGS,
  type PackSettings,
  packItems,
  packLocationTarget,
  packStockTarget,
  templateItemUnits,
  validPackSettings,
} from './emergencyPack'

const row = (key: string): TemplateItem => {
  const found = templateItems.find((item) => item.key === key)
  if (!found) throw new Error(`no template row ${key}`)
  return found
}

const goBag = (people = 1): PackSettings => ({
  pack: 'go-bag',
  people,
  days: 7,
  care: [],
  bottleLitres: 2,
})
const home = (people: number, days = 7, bottleLitres = 2): PackSettings => ({
  pack: 'home-stockpile',
  people,
  days,
  care: [],
  bottleLitres,
})

const targetOf = (key: string, settings: PackSettings) => {
  const item = row(key)
  return packStockTarget(item, settings, templateItemUnits(item, settings))
}

describe('packStockTarget', () => {
  it('home water: 3 L × 7 days × 4 people = 84 L, in 2 L bottles', () => {
    const target = targetOf('drinking-water-large', home(4))
    expect(target?.targetQuantity).toBe(84)
    expect(target?.packages).toBe(42)
    expect(target?.refillThreshold).toBe(84)
    expect(target?.rule).toEqual({
      kind: 'perPersonPerDay',
      amount: 3,
      in: 'measurement',
      days: 7,
      people: 4,
    })
  })

  it('go bag water: 2 × 600 mL × 3 people = 6 bottles (3,600 mL)', () => {
    const target = targetOf('drinking-water-small', goBag(3))
    expect(target?.packages).toBe(6)
    expect(target?.targetQuantity).toBe(3600)
  })

  it('rounds UP to whole bottles: 21 L in 2 L bottles is 11 bottles, 22 L', () => {
    const target = targetOf('drinking-water-large', home(1))
    expect(target?.packages).toBe(11)
    expect(target?.targetQuantity).toBe(22)
  })

  it('the bottle size changes the rounding: 21 L in 1.5 L bottles is 14 bottles', () => {
    const target = targetOf('drinking-water-large', home(1, 7, 1.5))
    expect(target?.packages).toBe(14)
    expect(target?.targetQuantity).toBe(21)
  })

  it('days count: 3 L × 14 days × 1 person = 42 L', () => {
    expect(targetOf('drinking-water-large', home(1, 14))?.targetQuantity).toBe(
      42,
    )
  })

  it('a row with no sourced amount gets 1 package per person (Q34)', () => {
    const target = targetOf('canned-food', home(3))
    expect(target?.targetQuantity).toBe(3)
    expect(target?.refillThreshold).toBe(3)
    expect(target?.rule).toEqual({ kind: 'onePerPerson', people: 3 })
  })

  it('a tool gets 1 per bag, whatever the number of people', () => {
    const target = targetOf('flashlight', goBag(4))
    expect(target?.targetQuantity).toBe(1)
    expect(target?.rule).toEqual({ kind: 'onePerBag' })
  })

  it('a household item in other units falls back to 1 package per person', () => {
    const item = row('drinking-water-large')
    const target = packStockTarget(item, home(2), {
      targetUnit: 'package',
      sameMeasurementUnit: false,
    })
    expect(target?.targetQuantity).toBe(2)
    expect(target?.rule.kind).toBe('onePerPerson')
  })

  it('a household item counted in packages gets packages', () => {
    const item = row('drinking-water-small')
    const target = packStockTarget(item, goBag(1), {
      targetUnit: 'package',
      amountPerPackage: 600,
      sameMeasurementUnit: true,
    })
    expect(target?.targetQuantity).toBe(2)
  })

  it('a row of the other pack has no target', () => {
    expect(targetOf('drinking-water-large', goBag())).toBeUndefined()
  })
})

describe('packItems', () => {
  it('leaves the care rows out while their box is off', () => {
    const keys = packItems(templateItems, { pack: 'go-bag', care: [] }).map(
      (item) => item.key,
    )
    expect(keys).toContain('drinking-water-small')
    expect(keys).toContain('flashlight')
    expect(keys).not.toContain('drinking-water-large')
    expect(keys).not.toContain('baby-bottles')
  })

  it('adds the rows of a care group whose box is on, and only those', () => {
    const items = packItems(templateItems, { pack: 'go-bag', care: ['baby'] })
    expect(items.map((item) => item.key)).toContain('baby-bottles')
    expect(
      items.filter(
        (item) =>
          item.emergency?.care !== undefined && item.emergency.care !== 'baby',
      ),
    ).toEqual([])
  })
})

describe('validPackSettings', () => {
  it('wants whole people, and days and a bottle size for the home', () => {
    expect(validPackSettings(goBag(1))).toBe(true)
    expect(validPackSettings(goBag(0))).toBe(false)
    expect(validPackSettings(goBag(1.5))).toBe(false)
    expect(validPackSettings(home(2, 0))).toBe(false)
    expect(validPackSettings(home(2, 7, 0))).toBe(false)
    expect(validPackSettings(home(2, 7, 1.5))).toBe(true)
  })
})

describe('packLocationTarget', () => {
  const locations = [
    { id: 'home', name: 'My Home', canStock: true },
    { id: 'bag', name: 'Go bag', canStock: true },
    { id: 'office', name: 'Office bag', canStock: false },
  ]

  it('reuses a location with the same name, so a second run makes no second one', () => {
    expect(packLocationTarget('  go BAG ', locations)).toEqual({
      kind: 'existing',
      id: 'bag',
      name: 'Go bag',
    })
  })

  it('makes a new location for a new name', () => {
    expect(packLocationTarget(' Dad bag ', locations)).toEqual({
      kind: 'new',
      name: 'Dad bag',
    })
  })

  it('never reuses a location the person may not stock', () => {
    expect(packLocationTarget('Office bag', locations).kind).toBe('new')
  })
})

describe('packLocationTarget inside a parent (sub-locations plan W4.1)', () => {
  const locations = [
    { id: 'home', name: 'My Home', canStock: true, parentId: null },
    { id: 'bag', name: 'Go bag', canStock: true, parentId: null },
    { id: 'home-bag', name: 'Go bag', canStock: true, parentId: 'home' },
  ]

  it('reuses only a location with the same name inside the picked parent', () => {
    expect(packLocationTarget('go bag', locations, 'home')).toEqual({
      kind: 'existing',
      id: 'home-bag',
      name: 'Go bag',
    })
  })

  it('makes a new sub-location when the parent has no location with that name', () => {
    expect(packLocationTarget('Go bag', locations, 'bag')).toEqual({
      kind: 'new',
      name: 'Go bag',
      parentId: 'bag',
    })
  })
})

describe('canMakePackSubLocation (sub-locations plan W4.1)', () => {
  const rows = [
    { id: 'home', parentId: null },
    { id: 'kitchen', parentId: 'home' },
    { id: 'office', parentId: null },
  ]

  it('local mode: always, when there is a location', () => {
    expect(canMakePackSubLocation(rows)).toBe(true)
  })

  it('cloud: true for an organizer of a top location', () => {
    expect(canMakePackSubLocation(rows, (top) => top === 'office')).toBe(true)
  })

  it('cloud: false for a person who is an organizer nowhere', () => {
    expect(canMakePackSubLocation(rows, () => false)).toBe(false)
  })

  it('cloud: an organizer role on a sub-location row alone does not count', () => {
    // The role of a sub-location is its top's role: only a top row is asked
    expect(canMakePackSubLocation(rows, (id) => id === 'kitchen')).toBe(false)
  })
})

describe('defaultPackParent', () => {
  const targets = [
    { id: 'home', status: 'ok' as const },
    { id: 'kitchen', status: 'notOrganizer' as const },
    { id: 'office', status: 'ok' as const },
  ]

  it('picks the active location when it can take the new location', () => {
    expect(defaultPackParent(targets, 'office')).toBe('office')
  })

  it('else the first location that can take it', () => {
    expect(defaultPackParent(targets, 'kitchen')).toBe('home')
  })

  it('null when no location can take it', () => {
    expect(defaultPackParent([{ id: 'a', status: 'tooDeep' }], 'a')).toBeNull()
  })
})

describe('PACK_LOCATION_WARNINGS (decision N9)', () => {
  it('turns the three switches on and keeps 180 days', () => {
    expect(PACK_LOCATION_WARNINGS).toEqual({
      warnExpiring: true,
      warnNotChecked: true,
      notCheckedDays: 180,
      warnLowStock: true,
    })
  })
})
