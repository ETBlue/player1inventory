import { GraphQLError } from 'graphql'
import { describe, expect, it } from 'vitest'
import { storedVendorCategoriesOf, vendorCategoriesForWrite } from './vendorCategories.js'

// `vendorCategoriesForWrite` (vendor categories design 2026-12-19, 5.1; plan
// PR VC1a, task VC1a.3).

function errorOf(run: () => unknown): GraphQLError | undefined {
  try {
    run()
  } catch (error) {
    if (error instanceof GraphQLError) return error
    throw error
  }
  return undefined
}

describe('vendorCategoriesForWrite', () => {
  it('writes nothing when categories is absent or null (the stored list stays)', () => {
    expect(vendorCategoriesForWrite({})).toEqual({})
    expect(vendorCategoriesForWrite({ categories: null })).toEqual({})
    expect(vendorCategoriesForWrite({ categories: null }, { forImport: true })).toEqual({})
  })

  it('writes an empty list for [] (clears the list)', () => {
    expect(vendorCategoriesForWrite({ categories: [] })).toEqual({ categories: [] })
  })

  it('stores the keys in the built-in order, without repeats', () => {
    expect(vendorCategoriesForWrite({ categories: ['online', 'supermarket', 'online'] })).toEqual({
      categories: ['supermarket', 'online'],
    })
  })

  it('refuses an unknown key on a direct write: BAD_USER_INPUT, reason VENDOR_CATEGORY_INVALID', () => {
    const error = errorOf(() => vendorCategoriesForWrite({ categories: ['supermarket', 'grocery'] }))
    expect(error).toBeInstanceOf(GraphQLError)
    expect(error?.extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'VENDOR_CATEGORY_INVALID',
      field: 'categories',
      unknown: ['grocery'],
    })
  })

  it('drops an unknown key on an import and keeps the known ones', () => {
    expect(vendorCategoriesForWrite({ categories: ['grocery', 'bakery'] }, { forImport: true })).toEqual({
      categories: ['bakery'],
    })
  })
})

describe('storedVendorCategoriesOf', () => {
  it('reads a stored list as it is, and anything else as an empty list', () => {
    expect(storedVendorCategoriesOf(['supermarket', 'online'])).toEqual(['supermarket', 'online'])
    expect(storedVendorCategoriesOf(undefined)).toEqual([])
    expect(storedVendorCategoriesOf(null)).toEqual([])
    expect(storedVendorCategoriesOf(['bakery', 3])).toEqual(['bakery'])
  })
})
