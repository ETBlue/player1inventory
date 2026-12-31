import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { AppLanguage, Context } from '../context.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
import { clearQueryLog } from '../test/countQueries.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import {
  householdMemberRow,
  householdRow,
  locationMemberRow,
} from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

// `clearAllData` (import.resolver.ts) clears the caller's HOUSEHOLD
// (households H3a, task 3.10; design *Purge*; decision H17).
//
// It runs on `householdWorld` (src/test/householdWorld.ts): `Household`,
// `HouseholdMember`, `LocationMember`, `Location` and `ItemStock` are real
// stores, so the role check, the lock, the location delete with its two
// cascades, and the "Home" it makes again are all real rows. The twelve other
// models it deletes are RECORDERS: each records its `deleteMany` argument and
// returns `{ count: 0 }`. So for those twelve this file pins the exact filter,
// not which rows it matches. The real-SQL proof that another household's rows
// survive is e2e/tests/purge-two-households.spec.ts.
//
// Every call is written to `events` in order, so a test can see that the lock
// comes first and that "Home" is made after the deletes.

const shared = vi.hoisted(() => ({
  events: [] as string[],
  /** The twenty-five models this file only records (twenty-one until interchangeable groups PR G1a; twelve until catalog templates PR N1b, seventeen until PR M1, eighteen until PR M1b, nineteen until vendor links PR V1b, twenty until vendor categories PR VC1b). */
  RECORDED: [
    'inventoryLog',
    'cartItem',
    'cart',
    'nameSuggestion',
    'nameProposalRejection',
    'linkSuggestion',
    'vendorCategorySuggestion',
    'recipeGroupLine',
    'itemGroupStock',
    'itemGroupMember',
    'itemGroup',
    'recipeItem',
    'recipe',
    'itemTag',
    'itemVendor',
    'itemNutrient',
    'item',
    'tag',
    'tagType',
    'vendor',
    'shelf',
    'nutrientEffect',
    'referenceOverride',
    'nutrient',
    'effect',
  ] as const,
}))
const { events } = shared

const txLog = vi.hoisted(() => ({ calls: [] as string[], options: [] as unknown[] }))

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { countingTransaction } = await import('../test/countQueries.js')
  const world = createHouseholdWorld()
  world.extend({ $transaction: countingTransaction(world.client.$transaction, txLog) })
  // The world's own model objects, held BEFORE `extend` replaces them on the
  // client, so each wrapper below calls the real one and not itself.
  const base = {
    household: world.client.household,
    itemStock: world.client.itemStock,
    location: world.client.location,
    householdActivity: world.client.householdActivity,
    locationNote: world.client.locationNote,
  }
  const recorders: Record<string, unknown> = {}
  for (const model of shared.RECORDED) {
    recorders[model] = {
      deleteMany: vi.fn(async (_args: unknown) => {
        shared.events.push(`delete:${model}`)
        return { count: 0 }
      }),
    }
  }
  world.extend({
    ...recorders,
    // The activity row (households H6 task J.2). Recorded as `log`, so a
    // test can see that it is written AFTER the deletes and "Home".
    householdActivity: {
      ...base.householdActivity,
      create: async (args: Parameters<typeof base.householdActivity.create>[0]) => {
        shared.events.push('log')
        return base.householdActivity.create(args)
      },
    },
    // The lock is `lockHouseholdOrForbid`, an `updateMany`, since households
    // H6 task J.4 (decision T52). It was `lockHousehold`, an `update`.
    household: {
      ...base.household,
      updateMany: async (args: Parameters<typeof base.household.updateMany>[0]) => {
        shared.events.push('lock')
        return base.household.updateMany(args)
      },
    },
    // The location notes (notes plan PR 2): a real store, so a test can see
    // which notes are left.
    locationNote: {
      ...base.locationNote,
      deleteMany: async (args: Parameters<typeof base.locationNote.deleteMany>[0]) => {
        shared.events.push('delete:locationNote')
        return base.locationNote.deleteMany(args)
      },
    },
    itemStock: {
      ...base.itemStock,
      deleteMany: async (args: Parameters<typeof base.itemStock.deleteMany>[0]) => {
        shared.events.push('delete:itemStock')
        return base.itemStock.deleteMany(args)
      },
    },
    location: {
      ...base.location,
      deleteMany: async (args: Parameters<typeof base.location.deleteMany>[0]) => {
        shared.events.push('delete:location')
        return base.location.deleteMany(args)
      },
      create: async (args: Parameters<typeof base.location.create>[0]) => {
        shared.events.push('create:location')
        return base.location.create(args)
      },
    },
  })
  return { prisma: { ...world.client, $world: world } }
})

// `requireHousehold` is wrapped, not replaced, so one test can make it answer
// with no household id. Every other test gets the real function.
vi.mock('../lib/authz.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/authz.js')>()
  return { ...real, requireHousehold: vi.fn(real.requireHousehold) }
})

import { prisma } from '../lib/prisma.js'
import { requireHousehold } from '../lib/authz.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world
const recorded = prisma as unknown as Record<
  string,
  { deleteMany: ReturnType<typeof vi.fn> }
>

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(
  query: string,
  userId = 'caller',
  language: AppLanguage = 'en',
) {
  const res = await server.executeOperation({ query }, { contextValue: { userId, language } })
  if (res.body.kind !== 'single') throw new Error('expected single result')
  return res.body.singleResult
}

const CLEAR = 'mutation { clearAllData }'
const LOCATIONS = 'query { locations { id name } }'

/** The deletes, in the order `clearAllData` runs them. */
const DELETE_ORDER = [
  'inventoryLog',
  'locationNote',
  'cartItem',
  'cart',
  'nameSuggestion',
  'nameProposalRejection',
  'linkSuggestion',
  'vendorCategorySuggestion',
  'recipeGroupLine',
  'itemGroupStock',
  'itemGroupMember',
  'itemGroup',
  'recipeItem',
  'recipe',
  'itemTag',
  'itemVendor',
  'itemNutrient',
  'itemStock',
  'item',
  'tag',
  'tagType',
  'vendor',
  'shelf',
  'nutrientEffect',
  'referenceOverride',
  'nutrient',
  'effect',
  'location',
] as const

// ── The fixture (plan H3a rule 10) ──
//
// | Person   | Household | Household role      | Location roles                       |
// |----------|-----------|---------------------|--------------------------------------|
// | caller   | hh-1      | set by each test    | loc-kitchen, loc-pantry: organizer   |
// | other    | hh-1      | owner, or manager   | loc-kitchen: participant             |
// | stranger | hh-2      | owner               | loc-theirs: organizer                |
//
// `other` always holds a DIFFERENT household role from the caller. hh-2 has a
// location, a role row and a stock row of its own, so a delete that is not
// scoped to hh-1 takes them too.
function seed(callerRole: 'owner' | 'manager' | 'member' = 'owner') {
  world.reset()
  world.stock.reset(
    [
      { id: 'loc-kitchen', householdId: 'hh-1', name: 'Kitchen', order: 0 },
      { id: 'loc-pantry', householdId: 'hh-1', name: 'Pantry', order: 1 },
      { id: 'loc-theirs', householdId: 'hh-2', name: 'Theirs', order: 0 },
    ],
    [
      makeStock({ id: 's-kitchen', itemId: 'item-1', locationId: 'loc-kitchen' }),
      makeStock({ id: 's-pantry', itemId: 'item-1', locationId: 'loc-pantry' }),
      makeStock({ id: 's-theirs', itemId: 'item-9', locationId: 'loc-theirs' }),
    ],
  )
  const ownerOfHh1 = callerRole === 'owner' ? 'caller' : 'other'
  world.seedHouseholds({
    households: [householdRow('hh-1', ownerOfHh1), householdRow('hh-2', 'stranger')],
    householdMembers: [
      householdMemberRow('hh-1', 'caller', callerRole),
      householdMemberRow('hh-1', 'other', callerRole === 'owner' ? 'manager' : 'owner'),
      householdMemberRow('hh-2', 'stranger', 'owner'),
    ],
    locationMembers: [
      locationMemberRow('loc-kitchen', 'caller', 'organizer'),
      locationMemberRow('loc-pantry', 'caller', 'organizer'),
      locationMemberRow('loc-kitchen', 'other', 'participant'),
      locationMemberRow('loc-theirs', 'stranger', 'organizer'),
    ],
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  events.length = 0
  seed()
})

describe('clearAllData clears the household', () => {
  it('household owner can clear the household: every delete is scoped to it, lock first, Home last', async () => {
    // When the owner clears the household
    const res = await run(CLEAR)

    // Then it succeeds
    expect(res.errors).toBeUndefined()
    expect(res.data?.clearAllData).toBe(true)

    // And the household lock comes FIRST, before any delete (task 3.6 review:
    // locking later can deadlock with `deleteLocation`), and "Home" is made
    // AFTER every delete
    expect(events).toEqual([
      'lock',
      ...DELETE_ORDER.map((model) => `delete:${model}`),
      'create:location',
      // The activity row comes last (households H6 task J.2), after every
      // delete: see the HOUSEHOLD_CLEARED tests below.
      'log',
    ])

    // And every recorded delete carries its exact household filter. Logs,
    // carts and cart items go through their LOCATION, never through the
    // `userId` of whoever wrote them (design *Purge*, issue #320).
    const expected: Record<(typeof shared.RECORDED)[number], unknown> = {
      inventoryLog: { where: { location: { householdId: 'hh-1' } } },
      cartItem: { where: { cart: { location: { householdId: 'hh-1' } } } },
      cart: { where: { location: { householdId: 'hh-1' } } },
      nameSuggestion: { where: { householdId: 'hh-1' } },
      nameProposalRejection: { where: { householdId: 'hh-1' } },
      linkSuggestion: { where: { householdId: 'hh-1' } },
      vendorCategorySuggestion: { where: { householdId: 'hh-1' } },
      recipeGroupLine: { where: { group: { householdId: 'hh-1' } } },
      itemGroupStock: { where: { group: { householdId: 'hh-1' } } },
      itemGroupMember: { where: { group: { householdId: 'hh-1' } } },
      itemGroup: { where: { householdId: 'hh-1' } },
      recipeItem: { where: { recipe: { householdId: 'hh-1' } } },
      recipe: { where: { householdId: 'hh-1' } },
      itemTag: { where: { item: { householdId: 'hh-1' } } },
      itemVendor: { where: { item: { householdId: 'hh-1' } } },
      itemNutrient: { where: { item: { householdId: 'hh-1' } } },
      item: { where: { householdId: 'hh-1' } },
      tag: { where: { householdId: 'hh-1' } },
      tagType: { where: { householdId: 'hh-1' } },
      vendor: { where: { householdId: 'hh-1' } },
      shelf: { where: { householdId: 'hh-1' } },
      nutrientEffect: { where: { householdId: 'hh-1' } },
      referenceOverride: { where: { householdId: 'hh-1' } },
      nutrient: { where: { householdId: 'hh-1' } },
      effect: { where: { householdId: 'hh-1' } },
    }
    for (const model of shared.RECORDED) {
      expect(recorded[model]?.deleteMany.mock.calls, model).toStrictEqual([[expected[model]]])
    }
  })

  it('asks for a longer time limit than Prisma\'s 5 seconds: about 32 queries, each a slow round trip in production', async () => {
    clearQueryLog(txLog)
    expect((await run(CLEAR)).errors).toBeUndefined()
    expect(txLog.options).toEqual([LONG_TRANSACTION])
  })

  it('household owner who clears keeps the other household untouched, and their own household is emptied', async () => {
    await run(CLEAR)

    // hh-2's location, role row and stock row are all still there
    expect(world.stock.state.locations.filter((l) => l.householdId === 'hh-2').map((l) => l.id)).toEqual([
      'loc-theirs',
    ])
    expect(world.stock.state.itemStocks.map((s) => s.id)).toEqual(['s-theirs'])
    // And of hh-1's old locations, none is left, nor any of their role rows
    // (one was `other`'s, so nothing here goes by who wrote the row)
    const ids = world.stock.state.locations.map((l) => l.id)
    expect(ids).not.toContain('loc-kitchen')
    expect(ids).not.toContain('loc-pantry')
    expect(
      world.households.state.locationMembers.filter((m) =>
        ['loc-kitchen', 'loc-pantry'].includes(m.locationId),
      ),
    ).toEqual([])
    // And the household and its members stay (design *Purge*: keeps the
    // household, its members, their household roles)
    expect(world.households.state.households.map((h) => h.id).sort()).toEqual(['hh-1', 'hh-2'])
    expect(world.households.state.householdMembers).toHaveLength(3)
  })

  it('household owner sees one "Home", with an organizer row, after clearing', async () => {
    // Given the owner has cleared the household
    await run(CLEAR)

    // When the locations are read
    const res = await run(LOCATIONS)

    // Then there is exactly one, "Home"
    expect(res.errors).toBeUndefined()
    const locations = res.data?.locations as { id: string; name: string }[]
    expect(locations).toHaveLength(1)
    const home = locations[0]
    expect(home?.name).toBe('Home')
    // And it is a location of the same household, with the caller as organizer
    expect(world.stock.state.locations.find((l) => l.id === home?.id)?.householdId).toBe('hh-1')
    expect(
      world.households.state.locationMembers.filter((m) => m.locationId === home?.id),
    ).toEqual([expect.objectContaining({ userId: 'caller', role: 'organizer' })])
  })

  it('household owner who uses the app in TW Mandarin gets the TW Mandarin name for Home', async () => {
    await run(CLEAR, 'caller', 'tw')

    const hh1 = world.stock.state.locations.filter((l) => l.householdId === 'hh-1')
    expect(hh1.map((l) => l.name)).toEqual(['住家'])
  })

  it('makes "Home" in the same transaction as the deletes: if it fails, nothing is deleted', async () => {
    // Given the "Home" create fails, as a `P2002` from
    // "Location_one_default_per_user_key" would
    const create = world.client.location.create
    const spy = vi
      .spyOn(world.client.location, 'create')
      .mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }))

    // When the owner clears the household
    const res = await run(CLEAR)
    spy.mockRestore()
    expect(world.client.location.create).toBe(create)

    // Then the mutation fails, and the deletes it ran are rolled back
    expect(res.errors).toBeDefined()
    expect(world.stock.state.locations.map((l) => l.id).sort()).toEqual([
      'loc-kitchen',
      'loc-pantry',
      'loc-theirs',
    ])
    expect(world.households.state.locationMembers).toHaveLength(4)
    expect(world.stock.state.itemStocks).toHaveLength(3)
  })
})

describe('clearAllData and the notes (notes plan PR 2, task 2.8; design 6.6)', () => {
  function note(id: string, locationId: string) {
    return {
      id,
      locationId,
      targetKey: 'location',
      vendorId: null,
      shelfId: null,
      recipeId: null,
      text: `note ${id}`,
      updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      updatedById: 'caller',
    }
  }

  it("household owner who clears deletes the household's notes and keeps the household description", async () => {
    // Given notes at both hh-1 locations and at hh-2, and a household description
    world.locationNotes.reset([note('n-kitchen', 'loc-kitchen'), note('n-pantry', 'loc-pantry'), note('n-theirs', 'loc-theirs')])
    const hh1 = world.households.state.households.find((h) => h.id === 'hh-1')
    if (!hh1) throw new Error('no hh-1')
    hh1.description = 'Our flat'

    // When the owner clears the household
    const res = await run(CLEAR)

    // Then hh-1's notes are gone, hh-2's stays, and the description stays
    // like the name
    expect(res.errors).toBeUndefined()
    expect(world.locationNotes.state.rows.map((r) => r.id)).toEqual(['n-theirs'])
    expect(world.households.state.households.find((h) => h.id === 'hh-1')?.description).toBe('Our flat')
    // And the notes went by their own scoped delete, not only by the cascade.
    // The rows alone cannot tell the two apart (the location delete takes them
    // too): `purge-coverage.test.ts` is the test that fails on a missing
    // `locationNote.deleteMany` in `deleteHouseholdData`.
    expect(events).toContain('delete:locationNote')
  })
})

describe('clearAllData writes one activity row (households H6 task J.2)', () => {
  function logRows() {
    return world.households.state.householdActivities.map((row) => ({
      householdId: row.householdId,
      actorId: row.actorId,
      action: row.action,
      targetUserId: row.targetUserId,
      locationId: row.locationId,
    }))
  }

  it('household owner who clears writes one HOUSEHOLD_CLEARED row, and older rows stay', async () => {
    // Given hh-1 already has a log row, and hh-2 has one of its own
    world.households.state.householdActivities.push(
      {
        id: 'act-old',
        householdId: 'hh-1',
        actorId: 'other',
        action: 'MEMBER_JOINED',
        targetUserId: null,
        locationId: null,
        details: null,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
      },
      {
        id: 'act-theirs',
        householdId: 'hh-2',
        actorId: 'stranger',
        action: 'MEMBER_LEFT',
        targetUserId: null,
        locationId: null,
        details: null,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
      },
    )

    // When the owner clears the household
    const res = await run(CLEAR)

    // Then the clear keeps the log: the old rows are there, and one new row
    // says who cleared which household
    expect(res.errors).toBeUndefined()
    expect(logRows()).toEqual([
      { householdId: 'hh-1', actorId: 'other', action: 'MEMBER_JOINED', targetUserId: null, locationId: null },
      { householdId: 'hh-2', actorId: 'stranger', action: 'MEMBER_LEFT', targetUserId: null, locationId: null },
      { householdId: 'hh-1', actorId: 'caller', action: 'HOUSEHOLD_CLEARED', targetUserId: null, locationId: null },
    ])
  })

  it('the clear and its row roll back together when the log write fails', async () => {
    // Given the log write will fail
    const spy = vi
      .spyOn(world.client.householdActivity, 'create')
      .mockRejectedValueOnce(new Error('the log write failed'))

    // When the owner clears the household
    const res = await run(CLEAR)
    spy.mockRestore()

    // Then the mutation fails, nothing is deleted, and there is no row
    expect(res.errors).toBeDefined()
    expect(world.stock.state.locations.map((l) => l.id).sort()).toEqual([
      'loc-kitchen',
      'loc-pantry',
      'loc-theirs',
    ])
    expect(world.stock.state.itemStocks).toHaveLength(3)
    expect(logRows()).toEqual([])
  })

  it('household manager who is refused writes no row', async () => {
    seed('manager')
    const res = await run(CLEAR)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(logRows()).toEqual([])
  })
})

describe('clearAllData is owner only', () => {
  for (const role of ['manager', 'member'] as const) {
    it(`household ${role} cannot clear the household, and nothing is deleted`, async () => {
      // Given the caller is a household `${role}` and `other` owns hh-1
      seed(role)

      // When the caller tries to clear it
      const res = await run(CLEAR)

      // Then it is refused after the lock and before any delete. Since
      // households H6 task J.4 the role is read AFTER the lock (decision
      // T52), so the lock is taken, and rolled back with the refusal.
      expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
      expect(events).toEqual(['lock'])
      expect(world.stock.state.locations).toHaveLength(3)
      expect(world.households.state.locationMembers).toHaveLength(4)
    })
  }
})

describe('clearAllData with no household id', () => {
  it('throws before the transaction, so an undefined id cannot become "no filter"', async () => {
    // Given the household lookup answers with no id. Prisma reads
    // `{ householdId: undefined }` as NO filter, so a delete with it would
    // empty that table for every household.
    vi.mocked(requireHousehold).mockResolvedValueOnce(undefined as unknown as string)

    // When the caller clears
    const res = await run(CLEAR)

    // Then it fails with the guard's own message, and nothing ran: no lock,
    // no delete, no role check against an undefined household
    expect(res.errors?.[0]?.message).toBe('clearAllData: no household id')
    expect(events).toEqual([])
    expect(world.stock.state.locations).toHaveLength(3)
  })
})
