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

  it('refuses a second PENDING row for the same target, field and language (P2002), and allows another language', async () => {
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
    const where = { itemId_field_lang_pendingSlot: { itemId: 'i1', field: 'names', lang: 'tw', pendingSlot: true } }
    await fake.client.upsert({ where, create: { ...BASE, itemId: 'i1' }, update: { text: 'never' } })
    await fake.client.upsert({ where, create: { ...BASE, itemId: 'i1', text: 'never' }, update: { text: '鮮奶' } })
    expect(fake.state.rows.map((r) => r.text)).toEqual(['鮮奶'])
    await expect(
      fake.client.upsert({ where: { itemId: 'i1' }, create: { ...BASE, itemId: 'i1' }, update: {} }),
    ).rejects.toThrow(/does not model/)
    // The (<target>, field, lang) key of M1 is gone since plan PR M1b.
    await expect(
      fake.client.upsert({
        where: { itemId_field_lang: { itemId: 'i1', field: 'names', lang: 'tw' } },
        create: { ...BASE, itemId: 'i1' },
        update: {},
      }),
    ).rejects.toThrow(/does not model/)
  })

  it('keeps any number of rejected rows beside one pending row; the pending key finds only the pending row', async () => {
    const fake = createNameSuggestionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1', text: '奶', state: 'rejected', rejectedAt: new Date() } })
    await fake.client.create({ data: { ...BASE, itemId: 'i1', text: '乳', state: 'rejected', rejectedAt: new Date() } })
    await fake.client.create({ data: { ...BASE, itemId: 'i1', text: '牛奶' } })
    // The generated column follows the state.
    expect(fake.state.rows.map((r) => [r.text, r.pendingSlot])).toEqual([
      ['奶', null],
      ['乳', null],
      ['牛奶', true],
    ])
    // An upsert by the pending key changes the pending row only.
    const where = { itemId_field_lang_pendingSlot: { itemId: 'i1', field: 'names', lang: 'tw', pendingSlot: true } }
    await fake.client.upsert({ where, create: { ...BASE, itemId: 'i1' }, update: { text: '鮮奶' } })
    expect(fake.state.rows.map((r) => r.text)).toEqual(['奶', '乳', '鮮奶'])
    // The same text twice in one slot is refused, also across states.
    await expect(
      fake.client.create({ data: { ...BASE, itemId: 'i1', text: '奶', state: 'rejected', rejectedAt: new Date() } }),
    ).rejects.toMatchObject({ code: 'P2002' })
    // A restore of a rejected row while a pending row exists is refused (P2002).
    await expect(
      fake.client.updateMany({ where: { id: { in: [fake.state.rows[0]?.id ?? ''] } }, data: { state: 'pending' } }),
    ).rejects.toMatchObject({ code: 'P2002' })
    // A reject frees the slot: its generated value becomes NULL.
    await fake.client.updateMany({ where: { state: 'pending' }, data: { state: 'rejected', rejectedAt: new Date() } })
    expect(fake.state.rows.every((r) => r.pendingSlot === null)).toBe(true)
  })

  it('refuses a write to the generated column', async () => {
    const fake = createNameSuggestionFake()
    await expect(fake.client.create({ data: { ...BASE, itemId: 'i1', pendingSlot: true } })).rejects.toThrow(/generated/)
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await expect(fake.client.updateMany({ where: {}, data: { pendingSlot: null } })).rejects.toThrow(/generated/)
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
  it('creates many rows in one statement: all of them, or none when one clashes (P2002)', async () => {
    const fake = createNameSuggestionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    // A batch with one clash adds nothing
    await expect(
      fake.client.createMany({ data: [{ ...BASE, itemId: 'i2' }, { ...BASE, itemId: 'i1', text: '鮮奶' }] }),
    ).rejects.toMatchObject({ code: 'P2002' })
    expect(fake.state.rows.map((r) => r.itemId)).toEqual(['i1'])
    // A clean batch adds every row, pending
    expect(await fake.client.createMany({ data: [{ ...BASE, itemId: 'i2' }, { ...BASE, tagId: 't1' }] })).toEqual({
      count: 2,
    })
    expect(fake.state.rows.map((r) => [r.itemId ?? r.tagId, r.pendingSlot])).toEqual([
      ['i1', true],
      ['i2', true],
      ['t1', true],
    ])
  })

  it('matches OR over the target columns, and refuses another key inside OR', async () => {
    const fake = createNameSuggestionFake()
    await fake.client.createMany({ data: [{ ...BASE, itemId: 'i1' }, { ...BASE, tagId: 't1' }, { ...BASE, itemId: 'i9' }] })
    const rows = await fake.client.findMany({
      where: { householdId: 'hh_1', OR: [{ itemId: { in: ['i1'] } }, { tagId: { in: ['t1'] } }] },
    })
    expect(rows.map((r) => r.itemId ?? r.tagId)).toEqual(['i1', 't1'])
    await expect(fake.client.findMany({ where: { OR: [{ text: '牛奶' }] } })).rejects.toThrow()
  })
})
