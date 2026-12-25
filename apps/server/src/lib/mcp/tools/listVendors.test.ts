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
        { id: 'ckv1', names: { en: 'Costco', tw: '好市多' }, description: null, links: [], categories: [] },
        { id: 'ckv2', names: { tw: '全聯' }, description: null, links: [], categories: [] },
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

describe('list_vendors links (vendor links plan PR V1b, task V1b.7)', () => {
  it('user sees the links each vendor has, each with its kind, and a title only where a person wrote one', () => {
    // Given a vendor with a website (with a title) and a map link, and one with no links
    const answer = shapeVendors({ id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 }, [
      {
        id: 'ckv1',
        names: [{ lang: 'en', value: 'PX Mart' }],
        links: [
          { url: 'https://www.pxmart.com.tw/', kind: 'website', title: 'Main site' },
          { url: 'https://maps.app.goo.gl/px1', kind: 'map', title: null },
        ],
      },
      { id: 'ckv2', names: [{ lang: 'tw', value: '全聯' }], links: [] },
    ])
    // Then the agent sees which links each vendor already has
    expect(answer.vendors.map((v) => v.links)).toEqual([
      [
        { url: 'https://www.pxmart.com.tw/', kind: 'website', title: 'Main site' },
        { url: 'https://maps.app.goo.gl/px1', kind: 'map' },
      ],
      [],
    ])
  })
})

describe('list_vendors categories (vendor categories plan PR VC1a, task VC1a.5)', () => {
  it('user sees the categories each vendor has, and an empty list where none are set', () => {
    // Given a vendor with two categories and one with none
    const answer = shapeVendors({ id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 }, [
      { id: 'ckv1', names: [{ lang: 'en', value: 'Costco' }], categories: ['warehouse', 'online'] },
      { id: 'ckv2', names: [{ lang: 'tw', value: '全聯' }], categories: [] },
    ])
    // Then the agent sees each vendor's keys as stored
    expect(answer.vendors.map((v) => v.categories)).toEqual([['warehouse', 'online'], []])
  })
})
