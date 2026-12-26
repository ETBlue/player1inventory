import { describe, expect, it } from 'vitest'
import { createLinkSuggestionFake } from './linkSuggestionFake.js'

// The fake must model the constraints of migration
// 20261221000000_add_link_suggestions (vendor links plan PR V1b, task V1b.2),
// or a resolver test can pass against code Postgres refuses.

const BASE = {
  householdId: 'hh_1',
  vendorId: 'v1',
  url: 'https://shop.example.com/',
  urlKey: 'https://shop.example.com/',
  kind: 'website',
  suggestedById: 'u1',
}

describe('linkSuggestionFake', () => {
  it('refuses a second row for the same vendor and address key, in any state (P2002)', async () => {
    const fake = createLinkSuggestionFake()
    await fake.client.create({ data: { ...BASE, state: 'rejected' } })
    await expect(fake.client.create({ data: { ...BASE } })).rejects.toMatchObject({ code: 'P2002' })
    // Another vendor, or another address, is another key.
    await fake.client.create({ data: { ...BASE, vendorId: 'v2' } })
    await fake.client.create({ data: { ...BASE, url: 'https://shop.example.com/a', urlKey: 'https://shop.example.com/a' } })
    expect(fake.state.rows).toHaveLength(3)
  })

  it('refuses an update that moves a row onto a taken key (P2002)', async () => {
    const fake = createLinkSuggestionFake()
    await fake.client.create({ data: { ...BASE, id: 'a' } })
    await fake.client.create({ data: { ...BASE, id: 'b', urlKey: 'k2' } })
    await expect(fake.client.updateMany({ where: { id: 'b' }, data: { urlKey: BASE.urlKey } })).rejects.toMatchObject({
      code: 'P2002',
    })
  })

  it('upserts by the whole vendorId_urlKey key only, keeping create and update apart', async () => {
    const fake = createLinkSuggestionFake()
    const where = { vendorId_urlKey: { vendorId: 'v1', urlKey: BASE.urlKey } }
    await fake.client.upsert({ where, create: { ...BASE }, update: { kind: 'never' } })
    await fake.client.upsert({ where, create: { ...BASE, kind: 'never' }, update: { kind: 'online-shop' } })
    expect(fake.state.rows.map((r) => r.kind)).toEqual(['online-shop'])
    await expect(fake.client.upsert({ where: { vendorId: 'v1' }, create: { ...BASE }, update: {} })).rejects.toThrow(
      /does not model/,
    )
  })

  it('defaults state, title and rejectedAt, and refuses an unknown where key', async () => {
    const fake = createLinkSuggestionFake()
    const row = await fake.client.create({ data: { ...BASE } })
    expect(row).toMatchObject({ state: 'pending', title: null, rejectedAt: null })
    await expect(fake.client.findMany({ where: { url: 'x' } })).rejects.toThrow()
  })

  it('returns copies, applies select, and cascades from a vendor and a household', async () => {
    const fake = createLinkSuggestionFake()
    await fake.client.create({ data: { ...BASE, id: 'a' } })
    await fake.client.create({ data: { ...BASE, id: 'b', vendorId: 'v2', householdId: 'hh_2' } })
    const [first] = await fake.client.findMany({ where: { id: 'a' }, select: { id: true, kind: true } })
    expect(first).toEqual({ id: 'a', kind: 'website' })
    if (first) first.kind = 'changed'
    expect(fake.state.rows[0]?.kind).toBe('website')
    fake.forget(['v1'])
    expect(fake.state.rows.map((r) => r.id)).toEqual(['b'])
    fake.forgetHouseholds(['hh_2'])
    expect(fake.state.rows).toEqual([])
  })
  it('creates many rows in one statement: all of them, or none when one clashes (P2002)', async () => {
    const fake = createLinkSuggestionFake()
    await fake.client.create({ data: { ...BASE, state: 'rejected' } })
    await expect(fake.client.createMany({ data: [{ ...BASE, vendorId: 'v2' }, { ...BASE }] })).rejects.toMatchObject({
      code: 'P2002',
    })
    expect(fake.state.rows.map((r) => r.vendorId)).toEqual(['v1'])
    expect(await fake.client.createMany({ data: [{ ...BASE, vendorId: 'v2' }, { ...BASE, vendorId: 'v3' }] })).toEqual({
      count: 2,
    })
    expect(fake.state.rows.map((r) => [r.vendorId, r.state])).toEqual([
      ['v1', 'rejected'],
      ['v2', 'pending'],
      ['v3', 'pending'],
    ])
  })
})
