// Behaviour tests for `shoppingNeedOf` in `@p1i/types`
// (`packages/types/src/quantity.ts`), design rule M11 and owner answer 17.
//
// A stock row is a shopping need when the item is active here and the app's
// stock status of its CURRENT amount (`getCurrentQuantity`, which converts
// packages for an item tracked in measurement) is `error` (`below_refill`) or
// `warning` (`at_refill`). Everything else is `null`. `packages/types` has no
// test runner of its own, so these tests live here and run in `pnpm test`
// (the server suite).
import { type StockConfigFields, type StockFields, shoppingNeedOf } from '@p1i/types'
import { describe, expect, it } from 'vitest'

// A package-tracked item, active, 5 on hand, target 4, refill 2.
function row(overrides: Partial<StockFields & StockConfigFields> = {}): StockFields & StockConfigFields {
  return {
    isActive: true,
    targetQuantity: 4,
    refillThreshold: 2,
    packedQuantity: 5,
    unpackedQuantity: 0,
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 1,
    ...overrides,
  }
}

describe('shoppingNeedOf', () => {
  it('is null for an inactive item, even with nothing on hand', () => {
    expect(shoppingNeedOf(row({ isActive: false, packedQuantity: 0 }))).toBeNull()
  })

  it('is below_refill for an active item below its refill level', () => {
    expect(shoppingNeedOf(row({ packedQuantity: 1 }))).toBe('below_refill')
  })

  it('is at_refill for an active item exactly at its refill level', () => {
    expect(shoppingNeedOf(row({ packedQuantity: 2 }))).toBe('at_refill')
  })

  it('is null for an active item above its refill level', () => {
    expect(shoppingNeedOf(row({ packedQuantity: 3 }))).toBeNull()
  })

  it('is null with 0 on hand, refill 0 and target 3 (owner answer 17)', () => {
    expect(
      shoppingNeedOf(row({ packedQuantity: 0, unpackedQuantity: 0, refillThreshold: 0, targetQuantity: 3 })),
    ).toBeNull()
  })

  it('reads the amount through getCurrentQuantity for an item tracked in measurement', () => {
    // Given 1 pack of 500 g and no opened stock, with a refill level of 600 g.
    // In grams that is 500, below 600. A plain packed + unpacked sum would be
    // 1, which is also below 600, so the refill level alone cannot tell the
    // two apart. With refill 1 the plain sum says "at refill" (1 === 1), but
    // 500 g is far above 1 g.
    const measured = row({
      targetUnit: 'measurement',
      measurementUnit: 'g',
      amountPerPackage: 500,
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 1000,
    })

    // Then 500 g below a 600 g refill level is below_refill
    expect(shoppingNeedOf({ ...measured, refillThreshold: 600 })).toBe('below_refill')
    // And 500 g above a 1 g refill level is no need
    expect(shoppingNeedOf({ ...measured, refillThreshold: 1 })).toBeNull()
  })
})
