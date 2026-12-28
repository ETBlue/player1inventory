import { describe, expect, it } from 'vitest'
import { createItemGroupFake } from './itemGroupFake.js'

// The constraints itemGroupFake models (migration
// 20261229000000_add_item_groups). A resolver test leans on each one, so each
// is pinned here directly.

function fakeWithGroup() {
  const f = createItemGroupFake()
  const now = f.tick()
  f.state.groups.push(
    { id: 'g1', name: 'a', names: {}, description: null, unit: null, unitNames: {}, householdId: 'h1', createdAt: now, updatedAt: now },
    { id: 'g2', name: 'b', names: {}, description: null, unit: null, unitNames: {}, householdId: 'h1', createdAt: now, updatedAt: now },
  )
  return f
}

describe('itemGroupFake', () => {
  it('refuses an item in a second group with P2002 (the unique itemId)', async () => {
    const f = fakeWithGroup()
    await f.client.itemGroupMember.create({ data: { groupId: 'g1', itemId: 'i1', countsAs: 1 } })
    await expect(f.client.itemGroupMember.create({ data: { groupId: 'g2', itemId: 'i1', countsAs: 1 } })).rejects.toMatchObject({ code: 'P2002' })
  })

  it('createMany writes all rows or none', async () => {
    const f = fakeWithGroup()
    await f.client.itemGroupMember.create({ data: { groupId: 'g2', itemId: 'i2', countsAs: 1 } })
    await expect(
      f.client.itemGroupMember.createMany({
        data: [
          { groupId: 'g1', itemId: 'i1', countsAs: 1 },
          { groupId: 'g1', itemId: 'i2', countsAs: 1 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'P2002' })
    expect(f.state.members.map((m) => m.itemId)).toEqual(['i2'])
  })

  it('refuses counts as 0 (the CHECK)', async () => {
    const f = fakeWithGroup()
    await expect(f.client.itemGroupMember.create({ data: { groupId: 'g1', itemId: 'i1', countsAs: 0 } })).rejects.toMatchObject({ code: '23514' })
  })

  it('refuses a second group stock row at one location, and a negative target', async () => {
    const f = fakeWithGroup()
    await f.client.itemGroupStock.create({ data: { groupId: 'g1', locationId: 'l1' } })
    await expect(f.client.itemGroupStock.create({ data: { groupId: 'g1', locationId: 'l1' } })).rejects.toMatchObject({ code: 'P2002' })
    await expect(f.client.itemGroupStock.create({ data: { groupId: 'g1', locationId: 'l2', targetQuantity: -1 } })).rejects.toMatchObject({ code: '23514' })
  })

  it('moves updatedAt forward on every write, so a conditional write on the old time matches nothing', async () => {
    const f = fakeWithGroup()
    const row = await f.client.itemGroupMember.create({ data: { groupId: 'g1', itemId: 'i1', countsAs: 1 } })
    const first = await f.client.itemGroupMember.updateMany({ where: { groupId: 'g1', itemId: 'i1', updatedAt: row.updatedAt }, data: { countsAs: 2 } })
    const second = await f.client.itemGroupMember.updateMany({ where: { groupId: 'g1', itemId: 'i1', updatedAt: row.updatedAt }, data: { countsAs: 3 } })
    expect([first.count, second.count]).toEqual([1, 0])
  })

  it('a group delete takes its members, stock rows and recipe lines; forgetItems and forgetLocations cascade', async () => {
    const f = fakeWithGroup()
    await f.client.itemGroupMember.create({ data: { groupId: 'g1', itemId: 'i1', countsAs: 1 } })
    await f.client.itemGroupMember.create({ data: { groupId: 'g2', itemId: 'i2', countsAs: 1 } })
    await f.client.itemGroupStock.create({ data: { groupId: 'g1', locationId: 'l1' } })
    await f.client.itemGroupStock.create({ data: { groupId: 'g2', locationId: 'l2' } })
    f.addLine({ recipeId: 'r1', groupId: 'g1', defaultAmount: 1 })
    await f.client.itemGroup.deleteMany({ where: { id: 'g1', householdId: 'h1' } })
    expect(f.state.members.map((m) => m.itemId)).toEqual(['i2'])
    expect(f.state.stocks.map((s) => s.locationId)).toEqual(['l2'])
    expect(f.state.lines).toEqual([])
    f.forgetItems(['i2'])
    f.forgetLocations(['l2'])
    expect(f.state.members).toEqual([])
    expect(f.state.stocks).toEqual([])
  })

  it('refuses an upsert and an unknown where key', async () => {
    const f = fakeWithGroup()
    expect(() => f.client.itemGroupStock.upsert()).toThrow(/never upserted/)
    await expect(f.client.itemGroup.findMany({ where: { userId: 'u' } })).rejects.toThrow(/userId/)
  })
})
