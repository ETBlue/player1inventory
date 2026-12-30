import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { LANGUAGE_STORAGE_KEY } from '@/lib/language'
import { useAppLanguage, useDisplayName, useUnitName } from './useDisplayName'

afterEach(async () => {
  await i18n.changeLanguage('en')
})

const MILK_BOTH = { name: 'Milk', names: { en: 'Milk', tw: '牛奶' } }
const MILK_EN_ONLY = { name: 'Milk', names: { en: 'Milk' } }

describe('useDisplayName', () => {
  it('user sees the name in the app language', async () => {
    // Given a TW app
    await i18n.changeLanguage('tw')
    const { result } = renderHook(() => useDisplayName())

    // Then a row with both names shows the TW one
    expect(result.current(MILK_BOTH)).toBe('牛奶')
  })

  it('user sees a name with one language in a TW app', async () => {
    await i18n.changeLanguage('tw')
    const { result } = renderHook(() => useDisplayName())
    expect(result.current(MILK_EN_ONLY)).toBe('Milk')
  })

  it('follows a language change while mounted', async () => {
    // Given an EN app showing Milk
    const { result } = renderHook(() => useDisplayName())
    expect(result.current(MILK_BOTH)).toBe('Milk')

    // When the language changes to TW
    await act(async () => {
      await i18n.changeLanguage('tw')
    })

    // Then the same row shows 牛奶
    expect(result.current(MILK_BOTH)).toBe('牛奶')
  })

  it('falls back to the old name when the row has no names map', async () => {
    await i18n.changeLanguage('tw')
    const { result } = renderHook(() => useDisplayName())
    // A test fixture or an old row: no map, or an empty one.
    expect(result.current({ name: 'Eggs' })).toBe('Eggs')
    expect(result.current({ name: 'Eggs', names: {} })).toBe('Eggs')
    expect(result.current({ name: 'Eggs', names: null })).toBe('Eggs')
  })

  it('prefers the map over the old name', async () => {
    await i18n.changeLanguage('tw')
    const { result } = renderHook(() => useDisplayName())
    // The mirror `name` is EN, but the map has a TW name.
    expect(result.current(MILK_BOTH)).toBe('牛奶')
    expect(result.current({ name: 'Old', names: { en: 'New' } })).toBe('New')
  })

  it('does not change the app language when it mounts', async () => {
    // Given a TW app whose stored choice is "auto" (so `useLanguage()` would
    // resolve "en" from the browser and switch the app to it on mount).
    // i18next itself caches "tw" when the test changes the language.
    await i18n.changeLanguage('tw')
    localStorage.removeItem(LANGUAGE_STORAGE_KEY)

    // When the display hooks mount
    const { result } = renderHook(() => {
      useUnitName()
      return useDisplayName()
    })

    // Then the app language is still TW, and nothing was stored
    expect(i18n.language).toBe('tw')
    expect(result.current(MILK_BOTH)).toBe('牛奶')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull()
  })
})

describe('useAppLanguage', () => {
  it('maps the i18next language to the app language', async () => {
    const { result } = renderHook(() => useAppLanguage())
    expect(result.current).toBe('en')
    await act(async () => {
      await i18n.changeLanguage('tw')
    })
    expect(result.current).toBe('tw')
  })
})

describe('useUnitName', () => {
  it('user sees the default package unit in the app language', async () => {
    // Given an item with no package unit
    const item = { packageUnitNames: {}, packageUnit: '' }

    // Then an EN app shows "pack"
    const { result } = renderHook(() => useUnitName())
    expect(result.current.packageUnit(item)).toBe('pack')
    expect(result.current.defaultPackageUnit).toBe('pack')

    // And a TW app shows 包
    await act(async () => {
      await i18n.changeLanguage('tw')
    })
    expect(result.current.packageUnit(item)).toBe('包')
    expect(result.current.defaultPackageUnit).toBe('包')
  })

  it('user sees a unit in the app language', async () => {
    await i18n.changeLanguage('tw')
    const { result } = renderHook(() => useUnitName())
    const item = {
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      packageUnit: 'bottle',
    }
    expect(result.current.packageUnit(item)).toBe('瓶')
    expect(result.current.unit({ en: 'g', tw: '公克' }, 'g')).toBe('公克')
    // A unit with one language shows that one
    expect(result.current.unit({ en: 'g' }, 'g')).toBe('g')
  })

  it('falls back to the old value only when the map is missing', async () => {
    const { result } = renderHook(() => useUnitName())
    // No map: the old value
    expect(result.current.unit(undefined, 'bottle')).toBe('bottle')
    expect(result.current.packageUnit({ packageUnit: 'bottle' })).toBe('bottle')
    // An empty map means "no unit", even when an old value is there
    expect(result.current.unit({}, 'bottle')).toBe('')
    // No measurement unit at all: empty, never the default package unit
    expect(result.current.unit({}, '')).toBe('')
    expect(result.current.unit(undefined, undefined)).toBe('')
  })

  it('gives the unit an amount is counted in', async () => {
    await i18n.changeLanguage('en')
    const { result } = renderHook(() => useUnitName())
    // Tracked by package: the package unit, or the default one
    expect(
      result.current.amountUnit({
        targetUnit: 'package',
        packageUnit: 'bottle',
      }),
    ).toBe('bottle')
    expect(result.current.amountUnit({ targetUnit: 'package' })).toBe('pack')
    // Tracked by measurement: the measurement unit
    expect(
      result.current.amountUnit({
        targetUnit: 'measurement',
        packageUnit: 'bag',
        measurementUnitNames: { en: 'g', tw: '公克' },
      }),
    ).toBe('g')
    // Tracked by measurement with no measurement unit: the package unit
    expect(
      result.current.amountUnit({
        targetUnit: 'measurement',
        packageUnit: 'bag',
        measurementUnitNames: {},
      }),
    ).toBe('bag')
  })
})
