import { describe, expect, it } from 'vitest'
import { consumableRuleOf } from '@p1i/types'

// `packages/types` has no `test` script, so `pnpm test` would never run a test
// file there. This file tests the shared helper from the server instead.
describe('consumableRuleOf', () => {
  it('keeps the two rule values', () => {
    expect(consumableRuleOf('consumable')).toBe('consumable')
    expect(consumableRuleOf('notConsumable')).toBe('notConsumable')
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an empty string', ''],
    ['another casing', 'Consumable'],
    ['another string', 'notconsumable'],
    ['a boolean', true],
    ['a number', 1],
    ['an object', { consumable: 'consumable' }],
  ])('answers undefined for %s', (_, value) => {
    expect(consumableRuleOf(value)).toBeUndefined()
  })
})
