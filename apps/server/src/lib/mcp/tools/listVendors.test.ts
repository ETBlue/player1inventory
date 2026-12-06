import { describe, expect, it } from 'vitest'
import { shapeVendors } from './listVendors.js'

// `list_vendors` (MCP plan PR 2b, task 2b.5; design 9.5).

describe('list_vendors', () => {
  it('gives every vendor its names as a map, both languages or one', () => {
    const answer = shapeVendors({ id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 }, [
      {
        id: 'ckv1',
        names: [
          { lang: 'en', value: 'Costco' },
          { lang: 'tw', value: '好市多' },
        ],
      },
      { id: 'ckv2', names: [{ lang: 'tw', value: '全聯' }] },
    ])
    expect(answer).toEqual({
      household: { id: 'hh_a', name: 'The Lin home' },
      vendors: [
        { id: 'ckv1', names: { en: 'Costco', tw: '好市多' } },
        { id: 'ckv2', names: { tw: '全聯' } },
      ],
    })
  })
})
