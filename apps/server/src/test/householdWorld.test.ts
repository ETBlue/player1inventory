import { describe, expect, it } from 'vitest'
import { createHouseholdWorld } from './householdWorld.js'

const T = new Date('2026-11-01T00:00:00.000Z')

function household(id: string, ownerId: string) {
  return { id, name: `${id} name`, ownerId, ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T }
}

// The world's own contract: what it adds on top of the three fakes it joins.
describe('householdWorld', () => {
  it('deleting a location deletes its LocationMember rows, as the foreign key cascade does', async () => {
    // Given two locations in one household, each with role rows
    const world = createHouseholdWorld()
    world.stock.reset(
      [
        { id: 'loc-1', householdId: 'hh-1', name: 'A', order: 0 },
        { id: 'loc-2', householdId: 'hh-1', name: 'B', order: 1 },
      ],
      [],
    )
    world.seedHouseholds({
      households: [household('hh-1', 'u1')],
      householdMembers: [{ householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T }],
      locationMembers: [
        { locationId: 'loc-1', userId: 'u1', role: 'organizer', createdAt: T },
        { locationId: 'loc-2', userId: 'u1', role: 'organizer', createdAt: T },
        { locationId: 'loc-2', userId: 'u2', role: 'viewer', createdAt: T },
      ],
    })

    // When one location is deleted
    await world.client.location.delete({ where: { id: 'loc-2' } })

    // Then that location's role rows are gone, and the other location's stay
    expect(world.households.state.locationMembers.map((m) => m.locationId)).toEqual(['loc-1'])
  })

  it('deleteMany on locations deletes their LocationMember rows too, and no others', async () => {
    // Given two households, each with a location and role rows
    const world = createHouseholdWorld()
    world.stock.reset(
      [
        { id: 'loc-1', householdId: 'hh-1', name: 'A', order: 0 },
        { id: 'loc-2', householdId: 'hh-1', name: 'B', order: 1 },
        { id: 'loc-3', householdId: 'hh-2', name: 'C', order: 0 },
      ],
      [],
    )
    world.seedHouseholds({
      households: [household('hh-1', 'u1'), household('hh-2', 'u2')],
      householdMembers: [
        { householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u2', role: 'owner', joinedAt: T },
      ],
      locationMembers: [
        { locationId: 'loc-1', userId: 'u1', role: 'organizer', createdAt: T },
        { locationId: 'loc-2', userId: 'u1', role: 'organizer', createdAt: T },
        { locationId: 'loc-3', userId: 'u2', role: 'organizer', createdAt: T },
      ],
    })

    // When hh-1's locations are deleted with one deleteMany
    const result = await world.client.location.deleteMany({ where: { householdId: 'hh-1' } })

    // Then the count is the locations, and only hh-2's role row is left
    expect(result).toEqual({ count: 2 })
    expect(world.households.state.locationMembers.map((m) => m.locationId)).toEqual(['loc-3'])
    // And the household rows are not touched
    expect(world.households.state.householdMembers).toHaveLength(2)
  })

  it('a delete that matches no location leaves the LocationMember rows alone', async () => {
    const world = createHouseholdWorld()
    world.stock.reset(
      [{ id: 'loc-1', householdId: 'hh-1', name: 'A', order: 0 }],
      [],
    )
    world.seedHouseholds({
      households: [household('hh-1', 'u1')],
      householdMembers: [{ householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T }],
      locationMembers: [{ locationId: 'loc-1', userId: 'u1', role: 'organizer', createdAt: T }],
    })

    await expect(world.client.location.delete({ where: { id: 'nope' } })).rejects.toMatchObject({
      code: 'P2025',
    })
    expect(world.households.state.locationMembers).toHaveLength(1)
  })

  it('extend adds models to the client and rolls their stores back with the rest', async () => {
    // Given a world with one extra model whose store is registered
    const world = createHouseholdWorld()
    const extra = { rows: [] as { id: string }[] }
    const things = {
      create: async ({ data }: { data: { id: string } }) => {
        extra.rows.push(data)
        return data
      },
    }
    world.extend({ things }, [extra])
    world.stock.reset([{ id: 'loc-1', householdId: 'hh-1' }], [])

    // When a transaction writes the extra model and a stock row, then throws
    const client = world.client as unknown as {
      things: typeof things
      $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>
    }
    await expect(
      client.$transaction(async (tx) => {
        const t = tx as typeof world.client & { things: typeof things }
        await t.things.create({ data: { id: 'thing-1' } })
        await t.itemStock.create({ data: { itemId: 'item-1', locationId: 'loc-1' } })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')

    // Then both writes are gone
    expect(extra.rows).toEqual([])
    expect(world.stock.state.itemStocks).toEqual([])

    // And outside a transaction the extra model is on the client
    await client.things.create({ data: { id: 'thing-2' } })
    expect(extra.rows).toEqual([{ id: 'thing-2' }])
  })

  it('a member row gives the person a User row the household read can see (H5b G.2)', async () => {
    // Given a member row and no User row
    const world = createHouseholdWorld()
    world.seedHouseholds({
      households: [household('hh-1', 'u1')],
      householdMembers: [{ householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T }],
    })

    // Then the read `ensureHousehold` makes finds the person and the membership
    const row = await world.client.user.findUnique({
      where: { id: 'u1' },
      select: { activeHouseholdId: true, householdMemberships: { select: { householdId: true } } },
    })
    expect(row).toEqual({ activeHouseholdId: null, householdMemberships: [{ householdId: 'hh-1' }] })
  })

  it('setActiveHousehold writes activeHouseholdId, creating the User row when there is none', async () => {
    const world = createHouseholdWorld()
    world.users.reset([])

    world.setActiveHousehold('u1', 'hh-2')
    expect(world.users.state.rows).toEqual([expect.objectContaining({ id: 'u1', activeHouseholdId: 'hh-2' })])

    world.setActiveHousehold('u1', 'hh-1')
    expect(world.users.state.rows).toEqual([expect.objectContaining({ id: 'u1', activeHouseholdId: 'hh-1' })])
  })
})

describe('householdWorld holds the invite store (households H5b, task G.3)', () => {
  it('the client has householdInvite, and a rolled-back transaction removes its write', async () => {
    // Given a world with one household
    const world = createHouseholdWorld()
    world.seedHouseholds({
      households: [household('hh-1', 'u1')],
    })
    const data = {
      householdId: 'hh-1',
      token: 't',
      householdRole: 'member' as const,
      locationRoles: [],
      createdById: 'u1',
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
    }

    // When an invite is written in a transaction that then throws
    await expect(
      world.client.$transaction(async (tx: unknown) => {
        await (tx as typeof world.client).householdInvite.create({ data })
        throw new Error('roll back')
      }),
    ).rejects.toThrow('roll back')

    // Then the store holds no invite, and a plain write is kept
    expect(world.households.state.householdInvites).toEqual([])
    await world.client.householdInvite.create({ data })
    expect(world.households.state.householdInvites).toHaveLength(1)
  })
})

describe('householdWorld: household.deleteMany cascades across the fakes (households H5b, task G.4)', () => {
  it('deletes the household locations, their stock rows, carts and cart rows, catalog rows, and sets activeHouseholdId to null', async () => {
    // Given two households; hh-1 has a location with an empty cart and a
    // stock row, and u1's active household is hh-1
    const world = createHouseholdWorld()
    world.stock.reset(
      [
        { id: 'loc-1', householdId: 'hh-1', name: 'A', order: 0 },
        { id: 'loc-2', householdId: 'hh-2', name: 'B', order: 0 },
      ],
      [],
    )
    world.seedHouseholds({
      households: [household('hh-1', 'u1'), household('hh-2', 'u2')],
      householdMembers: [
        { householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u2', role: 'owner', joinedAt: T },
      ],
      locationMembers: [
        { locationId: 'loc-1', userId: 'u1', role: 'organizer', createdAt: T },
        { locationId: 'loc-2', userId: 'u2', role: 'organizer', createdAt: T },
      ],
    })
    world.setActiveHousehold('u1', 'hh-1')
    world.setActiveHousehold('u2', 'hh-2')
    world.contents.rows.carts.push(
      { id: 'cart-1', locationId: 'loc-1' },
      { id: 'cart-2', locationId: 'loc-2' },
    )
    world.contents.rows.cartItems.push({ cartId: 'cart-2' })
    world.contents.rows.tags.push({ householdId: 'hh-2' })

    // When hh-1 is deleted
    const result = await world.client.household.deleteMany({ where: { id: { in: ['hh-1'] } } })

    // Then hh-1 and everything under it is gone, and hh-2 is untouched
    expect(result).toEqual({ count: 1 })
    expect(world.households.state.households.map((h) => h.id)).toEqual(['hh-2'])
    expect(world.stock.state.locations.map((l) => l.id)).toEqual(['loc-2'])
    expect(world.households.state.locationMembers.map((m) => m.locationId)).toEqual(['loc-2'])
    expect(world.contents.rows.carts.map((c) => c.id)).toEqual(['cart-2'])
    expect(world.contents.rows.cartItems).toEqual([{ cartId: 'cart-2' }])
    expect(world.contents.rows.tags).toEqual([{ householdId: 'hh-2' }])
    const active = Object.fromEntries(world.users.state.rows.map((r) => [r.id, r.activeHouseholdId]))
    expect(active).toEqual({ u1: null, u2: 'hh-2' })
  })

  it('the contents store rolls back with a transaction', async () => {
    const world = createHouseholdWorld()
    await expect(
      world.client.$transaction(async () => {
        world.contents.rows.items.push({ householdId: 'hh-1' })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(world.contents.rows.items).toEqual([])
  })

  it('has the householdActivity model; its rows roll back with a transaction and go with their household (H6 task J.1)', async () => {
    // Given two households
    const world = createHouseholdWorld()
    world.seedHouseholds({
      households: [household('hh-1', 'u1'), household('hh-2', 'u2')],
      householdMembers: [
        { householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u2', role: 'owner', joinedAt: T },
      ],
    })
    await world.client.householdActivity.create({
      data: { householdId: 'hh-1', actorId: 'u1', action: 'MEMBER_JOINED' },
    })
    await world.client.householdActivity.create({
      data: { householdId: 'hh-2', actorId: 'u2', action: 'MEMBER_JOINED' },
    })

    // When a transaction writes a row and then throws
    await expect(
      world.client.$transaction(async (tx: typeof world.client) => {
        await tx.householdActivity.create({
          data: { householdId: 'hh-1', actorId: 'u1', action: 'MEMBER_LEFT' },
        })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')

    // Then its row is gone
    expect(world.households.state.householdActivities.map((r) => r.action)).toEqual([
      'MEMBER_JOINED',
      'MEMBER_JOINED',
    ])

    // And deleting hh-1 deletes hh-1's row only
    await world.client.household.deleteMany({ where: { id: 'hh-1' } })
    expect(world.households.state.householdActivities.map((r) => r.householdId)).toEqual(['hh-2'])
  })
  it('has the ownershipOffer model; its rows roll back with a transaction and go with their household (H6b task K.1)', async () => {
    // Given two households, each with an offer
    const world = createHouseholdWorld()
    world.seedHouseholds({
      households: [household('hh-1', 'u1'), household('hh-2', 'u2')],
      householdMembers: [
        { householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T },
        { householdId: 'hh-1', userId: 'u3', role: 'member', joinedAt: T },
        { householdId: 'hh-2', userId: 'u2', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u3', role: 'member', joinedAt: T },
      ],
    })
    await world.client.ownershipOffer.create({
      data: { householdId: 'hh-1', toUserId: 'u3', fromUserId: 'u1', kind: 'transfer' },
    })
    await world.client.ownershipOffer.create({
      data: { householdId: 'hh-2', toUserId: 'u3', fromUserId: 'u2', kind: 'transfer' },
    })

    // When a transaction deletes one and then throws
    await expect(
      world.client.$transaction(async (tx: typeof world.client) => {
        await tx.ownershipOffer.deleteMany({ where: { householdId: 'hh-1' } })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')

    // Then it is back
    expect(world.households.state.ownershipOffers.map((r) => r.householdId)).toEqual(['hh-1', 'hh-2'])

    // And deleting hh-1 deletes hh-1's offer only
    await world.client.household.deleteMany({ where: { id: 'hh-1' } })
    expect(world.households.state.ownershipOffers.map((r) => r.householdId)).toEqual(['hh-2'])
  })
})

describe('householdWorld holds the location preference store (households H7b, task M.1, decision T75)', () => {
  /** Two households, three locations, and four preference rows. */
  function preferenceWorld() {
    const world = createHouseholdWorld()
    world.stock.reset(
      [
        { id: 'loc-1', householdId: 'hh-1', name: 'A', order: 0 },
        { id: 'loc-2', householdId: 'hh-1', name: 'B', order: 1 },
        { id: 'loc-3', householdId: 'hh-2', name: 'C', order: 0 },
      ],
      [],
    )
    world.seedHouseholds({
      households: [household('hh-1', 'u1'), household('hh-2', 'u2')],
      householdMembers: [
        { householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u2', role: 'owner', joinedAt: T },
      ],
    })
    world.locationPreferences.reset([
      { userId: 'u1', locationId: 'loc-1', customOrder: 1, lastVisitedAt: null, updatedAt: T },
      { userId: 'u1', locationId: 'loc-2', customOrder: 0, lastVisitedAt: null, updatedAt: T },
      { userId: 'u2', locationId: 'loc-2', customOrder: null, lastVisitedAt: T, updatedAt: T },
      { userId: 'u2', locationId: 'loc-3', customOrder: 0, lastVisitedAt: null, updatedAt: T },
    ])
    return world
  }

  function rowKeys(world: ReturnType<typeof preferenceWorld>): string[] {
    return world.locationPreferences.state.rows.map((r) => `${r.userId}@${r.locationId}`).sort()
  }

  it('deleting a location deletes its preference rows, as the foreign key cascade does', async () => {
    const world = preferenceWorld()
    await world.client.location.delete({ where: { id: 'loc-2' } })
    expect(rowKeys(world)).toEqual(['u1@loc-1', 'u2@loc-3'])
  })

  it('deleteMany on locations deletes their preference rows too, and no others', async () => {
    const world = preferenceWorld()
    await world.client.location.deleteMany({ where: { householdId: 'hh-2' } })
    expect(rowKeys(world)).toEqual(['u1@loc-1', 'u1@loc-2', 'u2@loc-2'])
  })

  it('deleting a household deletes the preference rows of its locations', async () => {
    const world = preferenceWorld()
    await world.client.household.deleteMany({ where: { id: { in: ['hh-1'] } } })
    expect(rowKeys(world)).toEqual(['u2@loc-3'])
  })

  it('a row for a location the world does not hold raises P2003', async () => {
    const world = preferenceWorld()
    await expect(
      world.client.locationPreference.upsert({
        where: { userId_locationId: { userId: 'u1', locationId: 'loc-gone' } },
        create: { userId: 'u1', locationId: 'loc-gone' },
        update: {},
      }),
    ).rejects.toMatchObject({ code: 'P2003' })
  })

  it('its rows roll back with a transaction, and the tx client has the model', async () => {
    const world = preferenceWorld()
    await expect(
      world.client.$transaction(async (tx: typeof world.client) => {
        await tx.locationPreference.deleteMany({ where: { userId: 'u1' } })
        await tx.locationPreference.upsert({
          where: { userId_locationId: { userId: 'u2', locationId: 'loc-1' } },
          create: { userId: 'u2', locationId: 'loc-1', customOrder: 5 },
          update: {},
        })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(rowKeys(world)).toEqual(['u1@loc-1', 'u1@loc-2', 'u2@loc-2', 'u2@loc-3'])
  })

  it('reset empties the store', () => {
    const world = preferenceWorld()
    world.reset()
    expect(world.locationPreferences.state.rows).toEqual([])
  })
})

describe('householdWorld holds the access token store (MCP plan PR 2a, task 2a.3)', () => {
  /** Two households; u1 has a token in each, u2 one in hh-2. */
  async function tokenWorld() {
    const world = createHouseholdWorld()
    world.seedHouseholds({
      households: [household('hh-1', 'u1'), household('hh-2', 'u2')],
      householdMembers: [
        { householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u2', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u1', role: 'member', joinedAt: T },
      ],
    })
    for (const [id, userId, householdId] of [
      ['tok-1', 'u1', 'hh-1'],
      ['tok-2', 'u1', 'hh-2'],
      ['tok-3', 'u2', 'hh-2'],
    ] as const) {
      await world.client.accessToken.create({
        data: { id, userId, householdId, name: id, tokenHash: `hash-${id}`, lastFour: 'AbCd' },
      })
    }
    return world
  }

  function tokenIds(world: Awaited<ReturnType<typeof tokenWorld>>): string[] {
    return world.accessTokens.state.rows.map((r) => r.id).sort()
  }

  it('deleting a household deletes its tokens, and no others', async () => {
    const world = await tokenWorld()
    await world.client.household.deleteMany({ where: { id: { in: ['hh-2'] } } })
    expect(tokenIds(world)).toEqual(['tok-1'])
  })

  it('a token for a household or a person the world does not hold raises P2003', async () => {
    const world = await tokenWorld()
    const data = { userId: 'u1', householdId: 'hh-gone', name: 'x', tokenHash: 'h-x', lastFour: 'AbCd' }
    await expect(world.client.accessToken.create({ data })).rejects.toMatchObject({ code: 'P2003' })
    await expect(
      world.client.accessToken.create({ data: { ...data, householdId: 'hh-1', userId: 'nobody' } }),
    ).rejects.toMatchObject({ code: 'P2003' })
  })

  it('its rows roll back with a transaction, and the tx client has the model', async () => {
    const world = await tokenWorld()
    const T2 = new Date('2026-12-01T00:00:00.000Z')
    await expect(
      world.client.$transaction(async (tx: typeof world.client) => {
        await tx.accessToken.updateMany({ where: { userId: 'u1' }, data: { revokedAt: T2 } })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(world.accessTokens.state.rows.map((r) => r.revokedAt)).toEqual([null, null, null])
  })

  it('a join that deletes an empty household takes its tokens (the where does not ask for them)', async () => {
    // The household fake has no `accessTokens` key in its where, so a
    // household that holds only tokens still matches "empty" (design 9.1).
    const world = await tokenWorld()
    const res = await world.client.household.deleteMany({
      where: { id: { in: ['hh-1'] }, members: { every: { userId: 'u1' } }, items: { none: {} } },
    })
    expect(res).toEqual({ count: 1 })
    expect(tokenIds(world)).toEqual(['tok-2', 'tok-3'])
  })

  it('reset empties the store', async () => {
    const world = await tokenWorld()
    world.reset()
    expect(world.accessTokens.state.rows).toEqual([])
  })
})

describe('householdWorld holds the location note store (notes plan PR 2, task 2.3)', () => {
  /** Two households, three locations, and one note at each location. */
  function noteWorld() {
    const world = createHouseholdWorld()
    world.stock.reset(
      [
        { id: 'loc-1', householdId: 'hh-1', name: 'A', order: 0 },
        { id: 'loc-2', householdId: 'hh-1', name: 'B', order: 1 },
        { id: 'loc-3', householdId: 'hh-2', name: 'C', order: 0 },
      ],
      [],
    )
    world.seedHouseholds({
      households: [household('hh-1', 'u1'), household('hh-2', 'u2')],
      householdMembers: [
        { householdId: 'hh-1', userId: 'u1', role: 'owner', joinedAt: T },
        { householdId: 'hh-2', userId: 'u2', role: 'owner', joinedAt: T },
      ],
    })
    world.locationNotes.reset(
      ['loc-1', 'loc-2', 'loc-3'].map((locationId) => ({
        id: `n-${locationId}`,
        locationId,
        targetKey: 'location',
        vendorId: null,
        shelfId: null,
        recipeId: null,
        text: 'x',
        updatedAt: T,
        updatedById: null,
      })),
    )
    return world
  }

  function noteIds(world: ReturnType<typeof noteWorld>): string[] {
    return world.locationNotes.state.rows.map((r) => r.id).sort()
  }

  it('deleting a location deletes its notes, as the foreign key cascade does', async () => {
    const world = noteWorld()
    await world.client.location.delete({ where: { id: 'loc-2' } })
    expect(noteIds(world)).toEqual(['n-loc-1', 'n-loc-3'])
  })

  it('deleteMany on locations deletes their notes too, and no others', async () => {
    const world = noteWorld()
    await world.client.location.deleteMany({ where: { householdId: 'hh-2' } })
    expect(noteIds(world)).toEqual(['n-loc-1', 'n-loc-2'])
  })

  it('deleting a household deletes the notes of its locations', async () => {
    const world = noteWorld()
    await world.client.household.deleteMany({ where: { id: { in: ['hh-1'] } } })
    expect(noteIds(world)).toEqual(['n-loc-3'])
  })

  it('its rows roll back with a transaction, and the tx client has the model', async () => {
    const world = noteWorld()
    await expect(
      world.client.$transaction(async (tx: typeof world.client) => {
        await tx.locationNote.deleteMany({ where: { locationId: 'loc-1' } })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(noteIds(world)).toEqual(['n-loc-1', 'n-loc-2', 'n-loc-3'])
  })

  it('reset empties the store', () => {
    const world = noteWorld()
    world.reset()
    expect(world.locationNotes.state.rows).toEqual([])
  })
})
