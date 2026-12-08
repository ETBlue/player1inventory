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
      household: { id: 'hh_a', name: 'The Lin home', description: null },
      vendors: [
        { id: 'ckv1', names: { en: 'Costco', tw: '好市多' }, description: null },
        { id: 'ckv2', names: { tw: '全聯' }, description: null },
      ],
    })
  })
})

describe('list_vendors descriptions (notes plan PR 4)', () => {
  it('user sees what each vendor and the household is, and null where nothing is written', () => {
    // Given a household and one vendor with a description, one without
    const answer = shapeVendors(
      { id: 'hh_a', name: 'The Lin home', description: 'Four people, two cats', stockFreshDays: 1 },
      [
        { id: 'ckv1', names: [{ lang: 'en', value: 'Costco' }], description: 'Bulk only.\nOpen on Sunday.' },
        { id: 'ckv2', names: [{ lang: 'tw', value: '全聯' }], description: null },
      ],
    )
    // Then each description is given as written, and null is kept
    expect(answer.household.description).toBe('Four people, two cats')
    expect(answer.vendors.map((v) => v.description)).toEqual(['Bulk only.\nOpen on Sunday.', null])
  })
})
