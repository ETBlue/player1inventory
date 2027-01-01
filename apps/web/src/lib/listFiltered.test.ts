import { describe, expect, it } from 'vitest'
import { isListFiltered } from './listFiltered'

describe('isListFiltered', () => {
  it('is false with no search, no filter and no view', () => {
    expect(isListFiltered({})).toBe(false)
    expect(
      isListFiltered({
        search: '   ',
        filterState: { storage: [] },
        consumableFilter: 'all',
        trackingUnitFilter: { kind: 'all' },
      }),
    ).toBe(false)
  })

  it.each([
    ['a search', { search: 'milk' }],
    ['a tag filter', { filterState: { storage: ['fridge'] } }],
    ['a vendor filter', { selectedVendorIds: ['v1'] }],
    ['a recipe filter', { selectedRecipeIds: ['r1'] }],
    ['the Consumable filter', { consumableFilter: 'consumable' }],
    ['the Unit filter', { trackingUnitFilter: { kind: 'package' as const } }],
    ['the Effects filter', { effectActive: true }],
    ['a view such as checked only', { viewActive: true }],
  ])('is true with %s', (_, input) => {
    expect(isListFiltered(input)).toBe(true)
  })
})
