import { describe, expect, it } from 'vitest'
import { createVendorCategorySuggestionFake } from './vendorCategorySuggestionFake.js'

// The fake must model the constraints of migration
// 20261228000000_add_vendor_category_suggestions (vendor categories plan PR
// VC1b, task VC1b.1), or a resolver test can pass against code Postgres
// refuses.

const BASE = { householdId: 'hh_1', vendorId: 'v1', category: 'supermarket', source: 'agent', suggestedById: 'u1' }

describe('vendorCategorySuggestionFake', () => {
  it('refuses a second row for the same vendor and category, in any state and from any source (P2002)', async () => {
    const fake = createVendorCategorySuggestionFake()
    await fake.client.create({ data: { ...BASE, source: 'template', state: 'rejected', suggestedById: null } })
    await expect(fake.client.create({ data: { ...BASE } })).rejects.toMatchObject({ code: 'P2002' })
    // Another vendor, or another category, is another key.
    await fake.client.create({ data: { ...BASE, vendorId: 'v2' } })
    await fake.client.create({ data: { ...BASE, category: 'online' } })
    expect(fake.state.rows).toHaveLength(3)
  })

  it('refuses an update that moves a row onto a taken key (P2002)', async () => {
    const fake = createVendorCategorySuggestionFake()
    await fake.client.create({ data: { ...BASE, id: 'a' } })
    await fake.client.create({ data: { ...BASE, id: 'b', category: 'online' } })
    await expect(fake.client.updateMany({ where: { id: 'b' }, data: { category: 'supermarket' } })).rejects.toMatchObject({
      code: 'P2002',
    })
  })

  it('defaults state and the nullable columns, requires source, and refuses an unknown where key', async () => {
    const fake = createVendorCategorySuggestionFake()
    const row = await fake.client.create({ data: { householdId: 'hh_1', vendorId: 'v1', category: 'online', source: 'agent' } })
    expect(row).toMatchObject({ state: 'pending', suggestedById: null, rejectedById: null, rejectedAt: null })
    await expect(fake.client.create({ data: { householdId: 'hh_1', vendorId: 'v1', category: 'pharmacy' } })).rejects.toThrow(
      /source is required/,
    )
    await expect(fake.client.findMany({ where: { suggestedById: 'u1' } })).rejects.toThrow()
    await expect(fake.client.upsert()).rejects.toThrow(/does not model/)
  })

  it('creates many rows in one statement: all or none, or skips taken keys with skipDuplicates', async () => {
    const fake = createVendorCategorySuggestionFake()
    await fake.client.create({ data: { ...BASE, state: 'rejected' } })
    await expect(fake.client.createMany({ data: [{ ...BASE, vendorId: 'v2' }, { ...BASE }] })).rejects.toMatchObject({
      code: 'P2002',
    })
    expect(fake.state.rows.map((r) => r.vendorId)).toEqual(['v1'])
    expect(
      await fake.client.createMany({ data: [{ ...BASE, vendorId: 'v2' }, { ...BASE }, { ...BASE, vendorId: 'v2' }], skipDuplicates: true }),
    ).toEqual({ count: 1 })
    expect(fake.state.rows.map((r) => [r.vendorId, r.state])).toEqual([
      ['v1', 'rejected'],
      ['v2', 'pending'],
    ])
  })

  it('returns copies, applies select, and cascades from a vendor and a household', async () => {
    const fake = createVendorCategorySuggestionFake()
    await fake.client.create({ data: { ...BASE, id: 'a' } })
    await fake.client.create({ data: { ...BASE, id: 'b', vendorId: 'v2', householdId: 'hh_2' } })
    const [first] = await fake.client.findMany({ where: { id: 'a' }, select: { id: true, category: true } })
    expect(first).toEqual({ id: 'a', category: 'supermarket' })
    if (first) first.category = 'changed'
    expect(fake.state.rows[0]?.category).toBe('supermarket')
    fake.forget(['v1'])
    expect(fake.state.rows.map((r) => r.id)).toEqual(['b'])
    fake.forgetHouseholds(['hh_2'])
    expect(fake.state.rows).toEqual([])
  })
})
