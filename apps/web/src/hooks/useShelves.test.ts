import { describe, expect, it } from 'vitest'
import type { FilterConfig } from '@/types'
import { toGqlFilterConfig } from './useShelves'

// The web knows a shelf's whole rule, so it always names `consumable` when it
// sends a `filterConfig`. "All" must go out as an explicit `null`: the server
// KEEPS the stored rule when the key is absent (shelf consumable decision C6).
describe('toGqlFilterConfig', () => {
  it('sends the Consumable rule', () => {
    expect(
      toGqlFilterConfig({ tagIds: ['t1'], consumable: 'notConsumable' }),
    ).toEqual({ tagIds: ['t1'], consumable: 'notConsumable' })
  })

  it('sends no rule as consumable: null, with the key present', () => {
    const gql = toGqlFilterConfig({ vendorIds: ['v1'] })
    expect(Object.keys(gql)).toContain('consumable')
    expect(gql.consumable).toBeNull()
  })

  it('sends a value that is not a rule as null', () => {
    const gql = toGqlFilterConfig({
      consumable: 'bogus',
    } as unknown as FilterConfig)
    expect(gql.consumable).toBeNull()
  })
})
