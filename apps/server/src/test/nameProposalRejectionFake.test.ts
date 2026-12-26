import { describe, expect, it } from 'vitest'
import { createNameProposalRejectionFake } from './nameProposalRejectionFake.js'

// The fake must model the constraints of migration
// 20261218000000_add_name_proposal_rejections (catalog templates plan PR
// M1b), or a resolver test can pass against code Postgres refuses.

const BASE = { householdId: 'hh_1', field: 'names', lang: 'tw', text: '牛奶', rejectedById: 'u1' }

describe('nameProposalRejectionFake', () => {
  it('refuses a row with no target, and a row with two (the CHECK)', async () => {
    const fake = createNameProposalRejectionFake()
    await expect(fake.client.create({ data: { ...BASE } })).rejects.toMatchObject({ code: '23514' })
    await expect(fake.client.create({ data: { ...BASE, itemId: 'i1', tagId: 't1' } })).rejects.toMatchObject({
      code: '23514',
    })
    expect(fake.state.rows).toEqual([])
  })

  it('refuses the same target, field, language and text (P2002), and allows another text', async () => {
    const fake = createNameProposalRejectionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await expect(fake.client.create({ data: { ...BASE, itemId: 'i1' } })).rejects.toMatchObject({ code: 'P2002' })
    // Another text for the same slot is another key: one row per rejected text.
    await fake.client.create({ data: { ...BASE, itemId: 'i1', text: '鮮奶' } })
    // The same id on another kind of target is another key.
    await fake.client.create({ data: { ...BASE, tagId: 'i1' } })
    expect(fake.state.rows).toHaveLength(3)
  })

  it('upserts by one whole compound key, keeping create and update apart', async () => {
    const fake = createNameProposalRejectionFake()
    const where = { itemId_field_lang_text: { itemId: 'i1', field: 'names', lang: 'tw', text: '牛奶' } }
    await fake.client.upsert({ where, create: { ...BASE, itemId: 'i1' }, update: { rejectedById: 'never' } })
    await fake.client.upsert({ where, create: { ...BASE, itemId: 'i1', rejectedById: 'never' }, update: {} })
    expect(fake.state.rows.map((r) => r.rejectedById)).toEqual(['u1'])
    await expect(
      fake.client.upsert({
        where: { itemId_field_lang: { itemId: 'i1', field: 'names', lang: 'tw' } },
        create: { ...BASE, itemId: 'i1' },
        update: {},
      }),
    ).rejects.toThrow(/does not model/)
  })

  it('applies where key by key, refuses an unknown key, and applies select', async () => {
    const fake = createNameProposalRejectionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await fake.client.create({ data: { ...BASE, householdId: 'hh_2', itemId: 'i2' } })
    expect(await fake.client.findMany({ where: { householdId: 'hh_1' }, select: { id: true } })).toEqual([
      { id: expect.any(String) },
    ])
    expect(await fake.client.count({ where: { itemId: { in: ['i1', 'i2'] } } })).toBe(2)
    await expect(fake.client.findMany({ where: { state: 'rejected' } })).rejects.toThrow(/state/)
  })

  it('returns copies, and models the cascades', async () => {
    const fake = createNameProposalRejectionFake()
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
  it('matches OR over the target columns, and refuses another key inside OR', async () => {
    const fake = createNameProposalRejectionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await fake.client.create({ data: { ...BASE, tagId: 't1' } })
    await fake.client.create({ data: { ...BASE, itemId: 'i9' } })
    const rows = await fake.client.findMany({
      where: { householdId: 'hh_1', OR: [{ itemId: { in: ['i1'] } }, { tagId: { in: ['t1'] } }] },
    })
    expect(rows.map((r) => r.itemId ?? r.tagId)).toEqual(['i1', 't1'])
    await expect(fake.client.findMany({ where: { OR: [{ text: '牛奶' }] } })).rejects.toThrow()
  })
  it('creates many rows in one statement; skipDuplicates leaves out a taken key, without it nothing is added', async () => {
    const fake = createNameProposalRejectionFake()
    await fake.client.create({ data: { ...BASE, itemId: 'i1' } })
    await expect(fake.client.createMany({ data: [{ ...BASE, itemId: 'i2' }, { ...BASE, itemId: 'i1' }] })).rejects.toMatchObject({
      code: 'P2002',
    })
    expect(fake.state.rows.map((r) => r.itemId)).toEqual(['i1'])
    const done = await fake.client.createMany({ data: [{ ...BASE, itemId: 'i2' }, { ...BASE, itemId: 'i1' }], skipDuplicates: true })
    expect(done).toEqual({ count: 1 })
    expect(fake.state.rows.map((r) => r.itemId)).toEqual(['i1', 'i2'])
  })
})
