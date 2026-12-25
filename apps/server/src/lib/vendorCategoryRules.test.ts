import { describe, expect, it } from 'vitest'
import { isVendorCategory, normalizeVendorCategories, VENDOR_CATEGORIES } from '@p1i/types'

// The pure vendor category rules in `packages/types/src/vendorCategories.ts`
// (vendor categories design 2026-12-19, section 3; plan PR VC1a, task VC1a.1).
// They live in `@p1i/types` so the web uses the same list; the test lives
// here, like `linkRules.test.ts`, because the package has no test runner of
// its own.

describe('VENDOR_CATEGORIES', () => {
  it('is the 26 keys of design section 3, in that order', () => {
    // Written out by hand, not read from the module: the order is the group
    // order in every vendor list, and a key is never renamed once stored.
    expect([...VENDOR_CATEGORIES]).toEqual([
      'supermarket',
      'hypermarket',
      'warehouse',
      'convenience',
      'department-store',
      'drugstore',
      'pharmacy',
      'home-goods',
      'furniture',
      'hardware',
      'bookstore',
      'electronics',
      'sports-outdoor',
      'baby',
      'pet',
      'organic',
      'specialty-food',
      'bakery',
      'food-maker',
      'market',
      'farm-direct',
      'restaurant',
      'online',
      'group-buy',
      'duty-free',
      'other',
    ])
  })
})

describe('isVendorCategory', () => {
  it('knows a built-in key', () => {
    expect(isVendorCategory('supermarket')).toBe(true)
    expect(isVendorCategory('sports-outdoor')).toBe(true)
  })

  it('refuses another casing, an unknown key and a non-string', () => {
    expect(isVendorCategory('Supermarket')).toBe(false)
    expect(isVendorCategory('SUPERMARKET')).toBe(false)
    expect(isVendorCategory('grocery')).toBe(false)
    expect(isVendorCategory('')).toBe(false)
    expect(isVendorCategory(null)).toBe(false)
    expect(isVendorCategory(1)).toBe(false)
  })
})

describe('normalizeVendorCategories', () => {
  it('sorts the keys into the built-in order', () => {
    expect(normalizeVendorCategories(['online', 'supermarket'])).toEqual({
      categories: ['supermarket', 'online'],
      unknown: [],
    })
  })

  it('drops a repeat', () => {
    expect(normalizeVendorCategories(['bakery', 'bakery', 'market'])).toEqual({
      categories: ['bakery', 'market'],
      unknown: [],
    })
  })

  it('drops an unknown key and reports it once', () => {
    expect(normalizeVendorCategories(['grocery', 'pharmacy', 'Pharmacy', 'grocery'])).toEqual({
      categories: ['pharmacy'],
      unknown: ['grocery', 'Pharmacy'],
    })
  })

  it('gives an empty list for an empty input', () => {
    expect(normalizeVendorCategories([])).toEqual({ categories: [], unknown: [] })
  })
})
