import { describe, expect, it } from 'vitest'
import { createNameSuggestionFake } from './nameSuggestionFake.js'

// The fake must model the constraints of migration
// 20261217000000_add_name_suggestions (catalog templates plan PR M1, task
// M1.2), or a resolver test can pass against code Postgres refuses.

const BASE = { householdId: 'hh_1', field: 'names', lang: 'tw', text: '牛奶', source: 'mcp', suggestedById: 'u1' }

describe('nameSuggestionFake', () => {
  it('refuses a row with no target, and a row with two (the CHECK)', async () => {
    const fake = createNameSuggestionFake()
    await expect(fake.client.create({ data: { ...BASE } })).rejects.toMatchObject({ code: '23514' })
    await expect(fake.client.create({ data: { ...BASE, itemId: 'i1', tagId: 't1' } })).rejects.toMatchObject({
      code: '23514',
    })
    expect(fake.state.rows).toEqual([])
  })

  it('refuses a second row for the same target, field and language (P2002), and allows another language', async () => {
    const fake = createNameSuggestionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await expect(fake.client.create({ data: { ...BASE, itemId: 'i1', text: '鮮奶' } })).rejects.toMatchObject({
      code: 'P2002',
    })
    await fake.client.create({ data: { ...BASE, itemId: 'i1', lang: 'en', text: 'Milk' } })
    // The same id on another kind of target is another key.
    await fake.client.create({ data: { ...BASE, tagId: 'i1' } })
    expect(fake.state.rows).toHaveLength(3)
  })

  it('upserts by one whole compound key, keeping create and update apart', async () => {
    const fake = createNameSuggestionFake()
    const where = { itemId_field_lang: { itemId: 'i1', field: 'names', lang: 'tw' } }
    await fake.client.upsert({ where, create: { ...BASE, itemId: 'i1' }, update: { text: 'never' } })
    await fake.client.upsert({ where, create: { ...BASE, itemId: 'i1', text: 'never' }, update: { text: '鮮奶' } })
    expect(fake.state.rows.map((r) => r.text)).toEqual(['鮮奶'])
    await expect(
      fake.client.upsert({ where: { itemId: 'i1' }, create: { ...BASE, itemId: 'i1' }, update: {} }),
    ).rejects.toThrow(/does not model/)
  })

  it('applies where key by key, refuses an unknown key, and applies select', async () => {
    const fake = createNameSuggestionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await fake.client.create({ data: { ...BASE, householdId: 'hh_2', itemId: 'i2' } })
    expect(await fake.client.findMany({ where: { householdId: 'hh_1' }, select: { id: true } })).toEqual([
      { id: expect.any(String) },
    ])
    expect(await fake.client.count({ where: { itemId: { in: ['i1', 'i2'] } } })).toBe(2)
    await expect(fake.client.findMany({ where: { userId: 'u1' } })).rejects.toThrow(/userId/)
  })

  it('deletes rejected rows older than a date with { lt }', async () => {
    const fake = createNameSuggestionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1', state: 'rejected', rejectedAt: new Date('2026-01-01') } })
    await fake.client.create({ data: { ...BASE, itemId: 'i2', state: 'rejected', rejectedAt: new Date('2026-03-01') } })
    await fake.client.create({ data: { ...BASE, itemId: 'i3' } })
    const { count } = await fake.client.deleteMany({
      where: { state: 'rejected', rejectedAt: { lt: new Date('2026-02-01') } },
    })
    expect(count).toBe(1)
    expect(fake.state.rows.map((r) => r.itemId)).toEqual(['i2', 'i3'])
  })

  it('returns copies, and models the cascades', async () => {
    const fake = createNameSuggestionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await fake.client.create({ data: { ...BASE, householdId: 'hh_2', vendorId: 'v1' } })
    const [read] = await fake.client.findMany()
    if (read) read.text = 'changed'
    expect(fake.state.rows[0]?.text).toBe('牛奶')
    fake.forget('itemId', ['i1'])
    expect(fake.state.rows.map((r) => r.vendorId)).toEqual(['v1'])
    fake.forgetHouseholds(['hh_2'])
    expect(fake.state.rows).toEqual([])
  })
})
