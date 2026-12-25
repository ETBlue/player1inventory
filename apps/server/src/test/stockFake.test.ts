import { describe, expect, it } from 'vitest'
import { createStockFake, makeStock } from './stockFake.js'

// The double's OWN contract.
//
// This file exists because of a mutation check that came back green. Making
// the fake's `create` silently dedupe instead of throwing P2002 left all 155
// server tests passing — no resolver reaches a duplicate `create`, because
// every writer either upserts or checks `findUnique` first. So the constraint
// modelling was unreachable, and the comment claiming it pinned "the whole
// idempotency claim" was false.
//
// The modelling is still worth having: it is what makes a FUTURE resolver that
// creates unconditionally fail here rather than in production. But an
// unreachable guard is one refactor away from being deleted as dead code, so
// it gets its own test — the fake is the thing under test here, deliberately.

describe('stockFake models the constraints resolvers rely on', () => {
  it('a duplicate create throws P2002, the way @@unique([itemId, locationId]) does', () => {
    // Given a row already exists for (item, location)
    const fake = createStockFake()
    fake.reset(
      [{ id: 'loc_a', householdId: 'hh_1' }],
      [makeStock({ id: 'st_1', itemId: 'item_1', locationId: 'loc_a' })],
    )

    // When a second create names the same pair
    const create = fake.client.itemStock.create({
      data: { itemId: 'item_1', locationId: 'loc_a' },
    })

    // Then it is rejected with Prisma's unique-violation code, and no second
    // row was left behind
    return create.then(
      () => {
        throw new Error('expected the duplicate create to throw')
      },
      (err: { code?: string }) => {
        expect(err.code).toBe('P2002')
        expect(fake.state.itemStocks).toHaveLength(1)
      },
    )
  })

  it('a create for a different location of the same item is allowed', async () => {
    // Given the item is stocked in loc_a
    const fake = createStockFake()
    fake.reset(
      [
        { id: 'loc_a', householdId: 'hh_1' },
        { id: 'loc_b', householdId: 'hh_1' },
      ],
      [makeStock({ id: 'st_1', itemId: 'item_1', locationId: 'loc_a' })],
    )

    // When it is stocked in loc_b too — the constraint is COMPOSITE, and a
    // fake that keyed on itemId alone would wrongly reject this
    await fake.client.itemStock.create({
      data: { itemId: 'item_1', locationId: 'loc_b' },
    })

    // Then both rows stand
    expect(fake.state.itemStocks).toHaveLength(2)
  })

  it('upsert takes the update branch on an existing row rather than a second create', async () => {
    // Given a row at 2 packed
    const fake = createStockFake()
    fake.reset(
      [{ id: 'loc_a', householdId: 'hh_1' }],
      [
        makeStock({
          id: 'st_1',
          itemId: 'item_1',
          locationId: 'loc_a',
          packedQuantity: 2,
        }),
      ],
    )

    // When an upsert increments it
    await fake.client.itemStock.upsert({
      where: { itemId_locationId: { itemId: 'item_1', locationId: 'loc_a' } },
      update: { packedQuantity: { increment: 3 } },
      create: { itemId: 'item_1', locationId: 'loc_a', packedQuantity: 3 },
    })

    // Then the one row moved to 5 — `{ increment }` is applied as an
    // increment, so a writer that assigned the delta instead is
    // distinguishable
    expect(fake.state.itemStocks).toHaveLength(1)
    expect(fake.state.itemStocks[0]?.packedQuantity).toBe(5)
  })

  it('location.create refuses userId and isDefault, the columns task 3.14 dropped', async () => {
    // Given an empty table
    const fake = createStockFake()
    fake.reset([], [])

    // When a writer still sends either dropped column
    for (const extra of [{ userId: 'user_1' }, { isDefault: true }]) {
      const create = fake.client.location.create({
        data: { id: 'loc_x', topLocationId: 'loc_x', name: 'Home', order: 0, householdId: 'hh_1', ...extra },
      })

      // Then it is refused, the way Prisma refuses an unknown argument. A
      // fake that stored the key would let a resolver write a column the
      // table does not have.
      await expect(create).rejects.toThrow(/is not a column of Location/)
    }
    // And no row is left behind
    expect(fake.state.locations).toHaveLength(0)
  })

  it('location.create refuses a row with no householdId, which is NOT NULL', async () => {
    const fake = createStockFake()
    fake.reset([], [])

    const create = fake.client.location.create({ data: { name: 'Home', order: 0 } })

    await expect(create).rejects.toThrow(/householdId` is required/)
    expect(fake.state.locations).toHaveLength(0)
  })

  // ─── Location writes the import mutations rely on (PR 4a task 5) ──────────
  //
  // `bulkCreateLocations` / `bulkUpsertLocations` write the PAYLOAD's own id,
  // so three things the other writers never needed are now load-bearing: the
  // id is honoured, the primary key is enforced, and `upsert`'s `update`
  // payload is applied separately from its `create`. Two of the four tests
  // below are not reachable from any resolver today and are pinned here for
  // the same reason as the P2002 tests above.

  it('location.create honours data.id instead of generating one', async () => {
    // Given an empty table
    const fake = createStockFake()
    fake.reset([], [])

    // When a row is created WITH an id, the way the import mutations do
    const row = await fake.client.location.create({
      data: { id: 'loc_from_payload', topLocationId: 'loc_from_payload', name: 'Pantry', order: 3, householdId: 'hh_1' },
    })

    // Then that exact id is stored. `inventoryLogFake` threw `data.id` away
    // until PR 4a task 3, which made "the payload's ids are preserved"
    // impossible to assert — and every row pointing at a location by id
    // depends on it.
    expect(row.id).toBe('loc_from_payload')
    expect(fake.state.locations[0]?.id).toBe('loc_from_payload')
  })

  it('location.create still generates an id when the writer sends none', async () => {
    // Given a table with one top location. Since the location tree
    // (sub-locations plan PR S1) every app writer makes the id itself
    // (`newLocationData`), so only a sub-location can be created without one
    // here: a top location must name its own id in `topLocationId`.
    const fake = createStockFake()
    fake.reset([{ id: 'top', householdId: 'hh_1' }], [])

    // When a writer creates a row without an id
    const row = await fake.client.location.create({
      data: { name: 'Home', order: 0, householdId: 'hh_1', parentId: 'top', topLocationId: 'top' },
    })

    // Then the fake supplies one, as the database's @default(cuid()) would
    expect(row.id).toMatch(/^loc-\d+$/)
  })

  it('itemStock.create keeps the id and the timestamps the writer supplies', async () => {
    // Given an import writing a backup's own id and timestamps verbatim
    const fake = createStockFake()
    fake.reset([{ id: 'loc_a', householdId: 'hh_1' }], [])
    const created = new Date('2026-02-03T04:05:06.000Z')
    const updated = new Date('2026-03-04T05:06:07.000Z')

    // When the row is created
    const row = await fake.client.itemStock.create({
      data: {
        id: 'stock_from_backup',
        itemId: 'item_1',
        locationId: 'loc_a',
        createdAt: created,
        updatedAt: updated,
      },
    })

    // Then all three are stored as given. Before PR 4a task 6 this generated
    // `stock-1` and stamped `new Date()` over both timestamps, which made
    // "the payload's ids and timestamps are preserved" impossible to assert.
    expect(row.id).toBe('stock_from_backup')
    expect(row.createdAt).toEqual(created)
    expect(row.updatedAt).toEqual(updated)
  })

  it('a create reusing an existing stock id throws P2002, the way the primary key does', async () => {
    // Given another account's row already holds that id — `ItemStock.id` is a
    // GLOBAL primary key, and this model has no userId column at all
    const fake = createStockFake()
    fake.reset(
      [{ id: 'loc_theirs', householdId: 'hh_2' }],
      [makeStock({ id: 'stock_taken', itemId: 'item_theirs', locationId: 'loc_theirs' })],
    )

    // When user_1's import tries to create the same id
    const create = fake.client.itemStock.create({
      data: { id: 'stock_taken', itemId: 'item_mine', locationId: 'loc_mine' },
    })

    // Then it is rejected and the existing row is left alone. A fake that
    // accepted the duplicate would hide a missing id check in
    // `bulkCreateItemStocks`.
    await expect(create).rejects.toMatchObject({ code: 'P2002' })
    expect(fake.state.itemStocks).toHaveLength(1)
    expect(fake.state.itemStocks[0]?.locationId).toBe('loc_theirs')
  })

  it('itemStock.update MOVES a row when the writer names itemId or locationId', async () => {
    // Given a stored row. No resolver reaches this today —
    // `bulkUpsertItemStocks` keeps both join keys OUT of its `update` payload
    // on purpose — so it is pinned here rather than left resting on a claim.
    // What it guards is the row steal in the shape a model with NO userId
    // column takes: there is nothing to reassign, so an attacker redirects the
    // row's two PARENTS instead, and the quantities leave the victim's pantry.
    // A fake that silently dropped these two keys would hide it.
    const fake = createStockFake()
    fake.reset(
      [
        { id: 'loc_theirs', householdId: 'hh_2' },
        { id: 'loc_mine', householdId: 'hh_1' },
      ],
      [makeStock({ id: 'st_1', itemId: 'item_theirs', locationId: 'loc_theirs' })],
    )

    // When an update names both join keys
    await fake.client.itemStock.update({
      where: { id: 'st_1' },
      data: { itemId: 'item_mine', locationId: 'loc_mine' },
    })

    // Then the row has moved to the other account's item and location
    expect(fake.state.itemStocks[0]).toMatchObject({
      itemId: 'item_mine',
      locationId: 'loc_mine',
    })
  })

  it('itemStock.delete throws when nothing matches, so a stale-pair drop cannot no-op', async () => {
    // Given an empty store
    const fake = createStockFake()
    fake.reset([{ id: 'loc_a', householdId: 'hh_1' }], [])

    // When a delete names an id no row holds
    const del = fake.client.itemStock.delete({ where: { id: 'nope' } })

    // Then it rejects. `bulkUpsertItemStocks` drops a stale row holding an
    // incoming (itemId, locationId) pair under a different id; a fake that
    // resolved silently would let a broken drop report success and the next
    // insert would then die with P2002.
    await expect(del).rejects.toThrow('ItemStock not found')
  })

  it('a create reusing an existing location id throws P2002, the way the primary key does', async () => {
    // Given another household already holds that id — `Location.id` is a
    // GLOBAL primary key
    const fake = createStockFake()
    fake.reset([{ id: 'loc_taken', householdId: 'hh_2' }], [])

    // When user_1's import tries to create the same id
    const create = fake.client.location.create({
      data: { id: 'loc_taken', topLocationId: 'loc_taken', name: 'Mine', order: 1, householdId: 'hh_1' },
    })

    // Then it is rejected and the existing row is left alone. A fake that
    // accepted the duplicate would hide a missing existence check in
    // `bulkCreateLocations`.
    await expect(create).rejects.toMatchObject({ code: 'P2002' })
    expect(fake.state.locations).toHaveLength(1)
    expect(fake.state.locations[0]?.householdId).toBe('hh_2')
  })

  it('location.upsert applies its update payload key by key and leaves omitted columns alone', async () => {
    // Given a row in hh_1
    const fake = createStockFake()
    fake.reset([{ id: 'loc_a', householdId: 'hh_1', name: 'Kitchen', order: 0 }], [])

    // When an upsert names only `name` and `order` — the exact shape
    // `bulkUpsertLocations` sends, which deliberately omits `householdId`
    const row = await fake.client.location.upsert({
      where: { id: 'loc_a' },
      create: { id: 'loc_a', name: 'Never', order: 9, householdId: 'hh_other' },
      update: { name: 'Kitchen Renamed', order: 2 },
    })

    // Then the named columns changed and the omitted one did not. A fake that
    // reused `create` for both — or ignored `update`, as
    // `shoppingFake.cart.upsert` did until task 4 — would report a row moved
    // to another household as if nothing had happened.
    expect(row).toMatchObject({ name: 'Kitchen Renamed', order: 2, householdId: 'hh_1' })
    expect(fake.state.locations).toHaveLength(1)
  })

  it('a location update that names a dropped column throws', async () => {
    // Given a stored row. No resolver sends `isDefault` or `userId` since
    // households H3a task 3.14, so this is pinned here.
    const fake = createStockFake()
    fake.reset([{ id: 'loc_a', householdId: 'hh_1' }], [])

    // When an update names `isDefault`
    const update = fake.client.location.upsert({
      where: { id: 'loc_a' },
      create: { id: 'loc_a', householdId: 'hh_1' },
      update: { isDefault: true },
    })

    // Then it is refused, as Prisma refuses an unknown argument
    await expect(update).rejects.toThrow(/is not a column of Location/)
  })

  it('location.findFirst models Prisma where semantics — an absent key filters nothing', async () => {
    // Given three locations in two households
    const fake = createStockFake()
    fake.reset(
      [
        { id: 'loc_other', householdId: 'hh_2' },
        { id: 'loc_mine', householdId: 'hh_1' },
        { id: 'loc_theirs', householdId: 'hh_2' },
      ],
      [],
    )

    // When the caller's household's location is looked up
    const mine = await fake.client.location.findFirst({ where: { householdId: 'hh_1' } })

    // Then it is theirs, not the first row in the table
    expect(mine?.id).toBe('loc_mine')

    // And a where clause missing `householdId` matches across households —
    // which is what makes a resolver that DROPS the scope visible instead of
    // silently green
    const unscoped = await fake.client.location.findFirst({})
    expect(unscoped?.id).toBe('loc_other')
    const all = await fake.client.location.findMany({})
    expect(all.map((l) => l.id)).toEqual(['loc_other', 'loc_mine', 'loc_theirs'])
  })

  it('location.findFirst refuses userId and isDefault in a where', async () => {
    const fake = createStockFake()
    fake.reset([{ id: 'loc_a', householdId: 'hh_1' }], [])

    await expect(fake.client.location.findFirst({ where: { userId: 'user_1' } })).rejects.toThrow(
      /userId/,
    )
    await expect(fake.client.location.findFirst({ where: { isDefault: true } })).rejects.toThrow(
      /isDefault/,
    )
  })

  // `itemStock.findMany({ where: { location: { householdId } } })` — the
  // relation filter `clearAllData` uses, because ItemStock has no scope column
  // of its own (root CLAUDE.md, Authorization). It was `location: { userId }`
  // until households H3a.
  //
  // Pinned here for the same reason the duplicate-create guard above is: no
  // resolver tested THROUGH this fake uses the key today (`allItemStocks`,
  // `itemStocksForItem` and `addItemToLocation` all live in
  // itemStock.resolver.test.ts, which has its own hand-written mock), so the
  // branch is unreachable from the resolver specs and one refactor away from
  // being deleted as dead code. The next whole-account reader tested through
  // this fake needs it: a fake that IGNORED the key would pass against a
  // resolver with no user scope at all.
  it('itemStock.findMany resolves the location relation filter through the Location row', async () => {
    // Given two households, each with a location holding one stock row
    const fake = createStockFake()
    fake.reset(
      [
        { id: 'loc_mine', householdId: 'hh_1' },
        { id: 'loc_mine_2', householdId: 'hh_1' },
        { id: 'loc_theirs', householdId: 'hh_2' },
      ],
      [
        makeStock({ id: 'st_mine', itemId: 'item_1', locationId: 'loc_mine' }),
        makeStock({ id: 'st_mine_2', itemId: 'item_2', locationId: 'loc_mine_2' }),
        makeStock({ id: 'st_theirs', itemId: 'item_3', locationId: 'loc_theirs' }),
      ],
    )

    // When the rows are read through the relation filter
    const mine = await fake.client.itemStock.findMany({
      where: { location: { householdId: 'hh_1' } },
    })

    // Then BOTH of hh_1's locations come back and hh_2's row does not.
    // Two locations is what makes this assertion mean anything — with one,
    // "the household's rows" and "this location's rows" are the same set.
    expect(mine.map((s) => s.id)).toEqual(['st_mine', 'st_mine_2'])

    // And an absent `location` key filters nothing, which is what makes a
    // resolver that DROPS the scope visible instead of silently green
    const unscoped = await fake.client.itemStock.findMany({})
    expect(unscoped.map((s) => s.id)).toEqual(['st_mine', 'st_mine_2', 'st_theirs'])
  })
})

// ── $transaction, added in PR 3c ─────────────────────────────────────────────
//
// The fake's rollback is the thing under test here. It has to be, for the same
// reason the duplicate-create guard above has its own test: a rollback that
// silently does nothing is WORSE than no rollback at all, because every later
// atomicity test would report as covered while proving nothing.
describe('stockFake $transaction rolls back', () => {
  function twoLocationFake() {
    const fake = createStockFake()
    // TWO locations with DIFFERENT quantities. With one location, "restored
    // every row" and "restored one row" are the same assertion.
    fake.reset(
      [
        { id: 'loc_kitchen', householdId: 'hh_1' },
        { id: 'loc_garage', householdId: 'hh_1' },
      ],
      [
        makeStock({
          id: 'st_kitchen',
          itemId: 'item_1',
          locationId: 'loc_kitchen',
          packedQuantity: 2,
          unpackedQuantity: 3,
        }),
        makeStock({
          id: 'st_garage',
          itemId: 'item_1',
          locationId: 'loc_garage',
          packedQuantity: 7,
          unpackedQuantity: 11,
        }),
      ],
    )
    return fake
  }

  it('a callback that throws leaves every row at its opening value', async () => {
    // Given two stock rows with different quantities
    const fake = twoLocationFake()

    // When a transaction updates BOTH rows, creates a third, and then throws
    await expect(
      fake.client.$transaction(async (tx: typeof fake.client) => {
        await tx.itemStock.update({
          where: { itemId_locationId: { itemId: 'item_1', locationId: 'loc_kitchen' } },
          data: { packedQuantity: 100 },
        })
        await tx.itemStock.update({
          where: { itemId_locationId: { itemId: 'item_1', locationId: 'loc_garage' } },
          data: { packedQuantity: 200 },
        })
        await tx.itemStock.create({
          data: { itemId: 'item_2', locationId: 'loc_kitchen' },
        })
        throw new Error('write 4 failed')
      }),
    ).rejects.toThrow('write 4 failed')

    // Then the third row is gone — the count check, which a SHALLOW copy would
    // also pass
    expect(fake.state.itemStocks).toHaveLength(2)

    // And each row's own NESTED field is back at its opening value. This is the
    // assertion a shallow copy fails: `state.itemStocks.slice()` restores the
    // array but shares the row objects, so `packedQuantity: 100` survives.
    const kitchen = fake.state.itemStocks.find((s) => s.id === 'st_kitchen')
    const garage = fake.state.itemStocks.find((s) => s.id === 'st_garage')
    expect(kitchen?.packedQuantity).toBe(2)
    expect(kitchen?.unpackedQuantity).toBe(3)
    expect(garage?.packedQuantity).toBe(7)
    expect(garage?.unpackedQuantity).toBe(11)
  })

  it('a callback that returns keeps every write', async () => {
    // Given the same two rows
    const fake = twoLocationFake()

    // When a transaction updates one row and returns
    const result = await fake.client.$transaction(async (tx: typeof fake.client) => {
      await tx.itemStock.update({
        where: { itemId_locationId: { itemId: 'item_1', locationId: 'loc_garage' } },
        data: { packedQuantity: 200 },
      })
      return 'committed'
    })

    // Then the write stands and the callback's value comes back
    expect(result).toBe('committed')
    expect(fake.state.itemStocks.find((s) => s.id === 'st_garage')?.packedQuantity).toBe(200)
    // And the row the transaction did not touch is untouched
    expect(fake.state.itemStocks.find((s) => s.id === 'st_kitchen')?.packedQuantity).toBe(2)
  })

  it('a registered store is rolled back two levels deep', async () => {
    // Given a test file's own store, whose rows hold an ARRAY OF OBJECTS — the
    // shape `Recipe.items` has, and the one a shallow copy cannot restore
    const fake = twoLocationFake()
    const extra = {
      recipes: [
        { id: 'r_1', items: [{ itemId: 'item_1', defaultAmount: 100 }] },
        { id: 'r_2', items: [{ itemId: 'item_1', defaultAmount: 250 }] },
      ],
    }
    fake.configureTransaction({ stores: [extra] })

    // When a transaction edits a recipe item two levels down, then throws
    await expect(
      fake.client.$transaction(async () => {
        extra.recipes[0].items[0].defaultAmount = 0.2
        extra.recipes[1].items.push({ itemId: 'item_9', defaultAmount: 1 })
        throw new Error('recipe write failed')
      }),
    ).rejects.toThrow('recipe write failed')

    // Then the nested field is back at its opening value, and the pushed entry
    // is gone
    expect(extra.recipes[0].items[0].defaultAmount).toBe(100)
    expect(extra.recipes[1].items).toHaveLength(1)
  })

  it('a key added during a failed transaction does not survive the rollback', async () => {
    // Given a store with one key
    const fake = twoLocationFake()
    const extra: Record<string, unknown> = { recipes: [] }
    fake.configureTransaction({ stores: [extra] })

    // When a transaction adds a SECOND key, then throws
    await expect(
      fake.client.$transaction(async () => {
        extra.carts = [{ id: 'c_1' }]
        throw new Error('cart write failed')
      }),
    ).rejects.toThrow('cart write failed')

    // Then the added key is gone. `Object.assign(store, snapshot)` alone would
    // leave it behind, because the snapshot has no entry to overwrite it with.
    expect('carts' in extra).toBe(false)
  })

  it('the array form is refused rather than faked', async () => {
    // Given a caller reaching for prisma.$transaction([...])
    const fake = twoLocationFake()

    // When the array form is used
    const call = fake.client.$transaction([Promise.resolve(1), Promise.resolve(2)])

    // Then it throws instead of pretending to roll back. The promises in the
    // array have already run by now, so any snapshot taken here is the state
    // AFTER those writes.
    await expect(call).rejects.toThrow(/only the interactive callback form/)
  })
})

// Households H3a, task 3.5 step 0. `householdFake` resolves the household of a
// location by reading `householdId` off these rows. Before this, the fake built
// each created row field by field and left `householdId` out. So every location
// belonged to no household, and every role check failed closed: right code and
// wrong code were refused alike.
describe('stockFake keeps the household of a location', () => {
  it('a created location keeps the householdId the writer gave', async () => {
    // Given an empty table
    const fake = createStockFake()
    fake.reset([], [])

    // When a location is created inside a household
    const row = await fake.client.location.create({
      data: { id: 'loc_new', topLocationId: 'loc_new', name: 'Home', order: 0, householdId: 'hh_1' },
    })

    // Then the returned row and the stored row both carry it
    expect(row.householdId).toBe('hh_1')
    expect(fake.state.locations[0]?.householdId).toBe('hh_1')
  })


  it('a location can be found by householdId, and by a list of ids', async () => {
    // Given two locations in two households
    const fake = createStockFake()
    fake.reset(
      [
        { id: 'loc_a', householdId: 'hh_1' },
        { id: 'loc_b', householdId: 'hh_2' },
      ],
      [],
    )

    // When each is looked up
    const inOne = await fake.client.location.findMany({ where: { householdId: 'hh_1' } })
    const byIds = await fake.client.location.findMany({ where: { id: { in: ['loc_b'] } } })

    // Then only the matching row comes back
    expect(inOne.map((l) => l.id)).toEqual(['loc_a'])
    expect(byIds.map((l) => l.id)).toEqual(['loc_b'])
  })

  it('an upsert update that names householdId moves the row into that household', async () => {
    const fake = createStockFake()
    fake.reset([{ id: 'loc_a', householdId: 'hh_0' }], [])

    await fake.client.location.upsert({
      where: { id: 'loc_a' },
      update: { householdId: 'hh_1' },
      create: {},
    })

    expect(fake.state.locations[0]?.householdId).toBe('hh_1')
  })
})

// Households H3a task 3.6. `location.resolver.ts` now runs on this fake (through
// `householdWorld.ts`) instead of a hand-written double, so the fake needs the
// location calls that resolver makes. Each one is pinned here.
describe('stockFake location calls for location.resolver.ts', () => {
  const rows = () => [
    { id: 'loc_b', householdId: 'hh_1', name: 'B', order: 2 },
    { id: 'loc_a', householdId: 'hh_1', name: 'A', order: 0 },
    { id: 'loc_c', householdId: 'hh_2', name: 'C', order: 1 },
  ]

  it('location.findMany sorts by orderBy, and keeps store order without one', async () => {
    const fake = createStockFake()
    fake.reset(rows(), [])

    const asc = await fake.client.location.findMany({ orderBy: { order: 'asc' } })
    const desc = await fake.client.location.findMany({
      orderBy: [{ order: 'desc' }, { id: 'asc' }],
    })
    const none = await fake.client.location.findMany({})

    expect(asc.map((l) => l.id)).toEqual(['loc_a', 'loc_c', 'loc_b'])
    expect(desc.map((l) => l.id)).toEqual(['loc_b', 'loc_c', 'loc_a'])
    expect(none.map((l) => l.id)).toEqual(['loc_b', 'loc_a', 'loc_c'])
  })

  it('location.findMany breaks an order tie by the next orderBy key', async () => {
    const fake = createStockFake()
    fake.reset(
      [
        { id: 'loc_z', householdId: 'hh_1', order: 1 },
        { id: 'loc_y', householdId: 'hh_1', order: 1 },
      ],
      [],
    )

    const sorted = await fake.client.location.findMany({
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    })

    expect(sorted.map((l) => l.id)).toEqual(['loc_y', 'loc_z'])
  })

  it('location.updateMany writes dataUpdatedAt on the matching rows only, and moves updatedAt (households H7b)', async () => {
    const fake = createStockFake()
    const old = new Date('2026-01-01T00:00:00.000Z')
    fake.reset(
      rows().map((r) => ({ ...r, updatedAt: old, createdAt: old })),
      [],
    )
    const T = new Date('2026-05-05T05:05:05.000Z')

    const result = await fake.client.location.updateMany({
      where: { id: { in: ['loc_a', 'loc_c', 'loc_gone'] } },
      data: { dataUpdatedAt: T },
    })

    expect(result).toEqual({ count: 2 })
    const byId = new Map(fake.state.locations.map((l) => [l.id, l]))
    expect(byId.get('loc_a')?.dataUpdatedAt).toEqual(T)
    expect(byId.get('loc_c')?.dataUpdatedAt).toEqual(T)
    expect(byId.get('loc_b')?.dataUpdatedAt).toBeUndefined()
    // Prisma's updateMany sets an @updatedAt column too.
    expect(byId.get('loc_a')?.updatedAt).not.toEqual(old)
    expect(byId.get('loc_b')?.updatedAt).toEqual(old)
  })

  it('location.updateMany refuses a column Location does not have, and an unknown where key', async () => {
    const fake = createStockFake()
    fake.reset(rows(), [])

    await expect(
      fake.client.location.updateMany({ where: { id: 'loc_a' }, data: { lastVisitedAt: new Date() } }),
    ).rejects.toThrow(/not a column of Location/)
    await expect(
      fake.client.location.updateMany({ where: { name: 'A' } as never, data: { dataUpdatedAt: null } }),
    ).rejects.toThrow()
  })

  it('location.create starts dataUpdatedAt at null', async () => {
    const fake = createStockFake()

    const row = await fake.client.location.create({
      data: { id: 'loc_n', topLocationId: 'loc_n', householdId: 'hh_1', name: 'N', order: 0 },
    })

    expect(row.dataUpdatedAt).toBeNull()
  })

  it('location.findMany refuses an orderBy it does not model', async () => {
    const fake = createStockFake()
    fake.reset(rows(), [])

    await expect(
      fake.client.location.findMany({ orderBy: { name: 'asc' } as never }),
    ).rejects.toThrow(/orderBy/)
  })

  it('location.count counts only the rows the where matches', async () => {
    const fake = createStockFake()
    fake.reset(rows(), [])

    expect(await fake.client.location.count({ where: { householdId: 'hh_1' } })).toBe(2)
    expect(await fake.client.location.count({ where: { householdId: 'hh_9' } })).toBe(0)
  })

  it('location.update changes the named columns of one row, and raises P2025 when none matches', async () => {
    const fake = createStockFake()
    fake.reset(rows(), [])

    const row = await fake.client.location.update({
      where: { id: 'loc_b' },
      data: { name: 'Shed' },
    })

    expect(row.name).toBe('Shed')
    expect(fake.state.locations.find((l) => l.id === 'loc_b')?.order).toBe(2)
    expect(fake.state.locations.find((l) => l.id === 'loc_a')?.name).toBe('A')
    await expect(
      fake.client.location.update({ where: { id: 'nope' }, data: { name: 'x' } }),
    ).rejects.toMatchObject({ code: 'P2025' })
  })

  it('location.delete removes one row and its stock rows, and raises P2025 when none matches', async () => {
    // Given two locations, each with a stock row
    const fake = createStockFake()
    fake.reset(rows(), [
      makeStock({ id: 's_b', itemId: 'item_1', locationId: 'loc_b' }),
      makeStock({ id: 's_a', itemId: 'item_1', locationId: 'loc_a' }),
    ])

    // When one location is deleted
    await fake.client.location.delete({ where: { id: 'loc_b' } })

    // Then its stock row goes with it (ON DELETE CASCADE), and the other stays
    expect(fake.state.locations.map((l) => l.id)).toEqual(['loc_a', 'loc_c'])
    expect(fake.state.itemStocks.map((s) => s.id)).toEqual(['s_a'])
    await expect(fake.client.location.delete({ where: { id: 'loc_b' } })).rejects.toMatchObject({
      code: 'P2025',
    })
  })

  it('location.deleteMany removes every matching row and their stock rows, and returns the count', async () => {
    // Given two locations in hh_1 and one in hh_2, each with a stock row
    // (households H3a task 3.10: `clearAllData` deletes a household's
    // locations with one deleteMany)
    const fake = createStockFake()
    fake.reset(rows(), [
      makeStock({ id: 's_b', itemId: 'item_1', locationId: 'loc_b' }),
      makeStock({ id: 's_a', itemId: 'item_1', locationId: 'loc_a' }),
      makeStock({ id: 's_c', itemId: 'item_1', locationId: 'loc_c' }),
    ])

    // When hh_1's locations are deleted
    const result = await fake.client.location.deleteMany({ where: { householdId: 'hh_1' } })

    // Then both go, with their stock rows (ON DELETE CASCADE), and hh_2's stay
    expect(result).toEqual({ count: 2 })
    expect(fake.state.locations.map((l) => l.id)).toEqual(['loc_c'])
    expect(fake.state.itemStocks.map((s) => s.id)).toEqual(['s_c'])

    // And a filter that matches nothing deletes nothing, without an error
    expect(await fake.client.location.deleteMany({ where: { householdId: 'hh_9' } })).toEqual({
      count: 0,
    })
    expect(fake.state.locations).toHaveLength(1)
  })

  it('itemStock.deleteMany through location: { householdId } deletes only that household’s stock', async () => {
    // Given stock rows at locations of two households
    const fake = createStockFake()
    fake.reset(rows(), [
      makeStock({ id: 's_b', itemId: 'item_1', locationId: 'loc_b' }),
      makeStock({ id: 's_a', itemId: 'item_2', locationId: 'loc_a' }),
      makeStock({ id: 's_c', itemId: 'item_1', locationId: 'loc_c' }),
    ])

    // When hh_1's stock is deleted through the location
    const result = await fake.client.itemStock.deleteMany({
      where: { location: { householdId: 'hh_1' } },
    })

    // Then only hh_2's row is left
    expect(result).toEqual({ count: 2 })
    expect(fake.state.itemStocks.map((s) => s.id)).toEqual(['s_c'])
  })

  it('location.deleteMany refuses a where key it does not model', async () => {
    const fake = createStockFake()
    fake.reset(rows(), [])

    await expect(
      fake.client.location.deleteMany({ where: { household: { ownerId: 'user_1' } } }),
    ).rejects.toThrow()
    expect(fake.state.locations).toHaveLength(3)
  })
})

describe('stockFake itemStock.findMany orderBy', () => {
  function fakeWithRows() {
    const fake = createStockFake()
    fake.reset(
      [],
      [
        makeStock({ id: 's-3', itemId: 'item-b', locationId: 'loc-2' }),
        makeStock({ id: 's-1', itemId: 'item-b', locationId: 'loc-1' }),
        makeStock({ id: 's-2', itemId: 'item-a', locationId: 'loc-1' }),
      ],
    )
    return fake
  }

  it('returns store order when no orderBy is given', async () => {
    const rows = await fakeWithRows().client.itemStock.findMany({})
    expect(rows.map((r) => r.id)).toEqual(['s-3', 's-1', 's-2'])
  })

  it('applies an array of clauses as a tie-break chain', async () => {
    const rows = await fakeWithRows().client.itemStock.findMany({
      orderBy: [{ locationId: 'asc' }, { itemId: 'asc' }],
    })
    expect(rows.map((r) => r.id)).toEqual(['s-2', 's-1', 's-3'])
  })

  it('applies one clause, and desc', async () => {
    const rows = await fakeWithRows().client.itemStock.findMany({
      orderBy: { locationId: 'desc' },
    })
    expect(rows.map((r) => r.id)).toEqual(['s-3', 's-1', 's-2'])
  })

  it('throws on a column it does not model', async () => {
    await expect(
      fakeWithRows().client.itemStock.findMany({
        orderBy: { updatedAt: 'asc' } as unknown as { itemId: 'asc' },
      }),
    ).rejects.toThrow(/orderBy 'updatedAt'/)
  })

  // `importCheck` (households H4 task E.2) reads many stock ids in one call.
  it('filters by id as a string or as { in }', async () => {
    const fake = fakeWithRows()
    const many = await fake.client.itemStock.findMany({ where: { id: { in: ['s-1', 's-3', 's-9'] } } })
    expect(many.map((r) => r.id)).toEqual(['s-3', 's-1'])
    const one = await fake.client.itemStock.findMany({ where: { id: 's-2' } })
    expect(one.map((r) => r.id)).toEqual(['s-2'])
  })
})

// Every read and write returns a COPY, never the stored row (since
// 2026-11-15). Prisma returns a new object for every call. Before that date
// `findUnique` and `upsert` returned the LIVE row, so a test could compute a
// value from the wrong read and still pass (found in households H3b task B.6).
//
// Each case changes the returned object, a number AND the time inside a
// `Date`, then reads the store. A shallow copy (`{ ...row }`) would keep the
// stored `Date` and fail the `Date` half, so the check proves a deep copy.
describe('stockFake returns copies, not the stored rows', () => {
  const DUE = new Date('2026-12-24T00:00:00.000Z')

  function seeded() {
    const fake = createStockFake()
    fake.reset(
      [
        {
          id: 'loc_a',
          householdId: 'hh_1',
          name: 'Home',
          order: 0,
          createdAt: new Date(DUE),
          updatedAt: new Date(DUE),
        },
      ],
      [
        makeStock({
          id: 'st_1',
          itemId: 'item_1',
          locationId: 'loc_a',
          packedQuantity: 2,
          dueDate: new Date(DUE),
        }),
      ],
    )
    return fake
  }

  type Fake = ReturnType<typeof seeded>
  type StockLike = { packedQuantity: number; dueDate: Date | null }
  type LocationLike = { name?: string; createdAt?: Date }

  const STOCK_CASES: { name: string; call: (f: Fake) => Promise<StockLike | null | undefined> }[] = [
    { name: 'itemStock.findUnique', call: (f) => f.client.itemStock.findUnique({ where: { id: 'st_1' } }) },
    { name: 'itemStock.findFirst', call: (f) => f.client.itemStock.findFirst({ where: { id: 'st_1' } }) },
    {
      name: 'itemStock.findMany',
      call: async (f) => (await f.client.itemStock.findMany({ where: { id: 'st_1' } }))[0],
    },
    {
      name: 'itemStock.update',
      call: (f) => f.client.itemStock.update({ where: { id: 'st_1' }, data: { unpackedQuantity: 1 } }),
    },
    {
      name: 'itemStock.upsert (row exists)',
      call: (f) =>
        f.client.itemStock.upsert({
          where: { itemId_locationId: { itemId: 'item_1', locationId: 'loc_a' } },
          update: { unpackedQuantity: 1 },
          create: { itemId: 'item_1', locationId: 'loc_a' },
        }),
    },
  ]

  for (const c of STOCK_CASES) {
    it(`${c.name}: changing the returned row leaves the stored row alone`, async () => {
      // Given one stored stock row with 2 packed and a due date
      const fake = seeded()

      // When the caller changes the row it got back
      const row = await c.call(fake)
      if (!row?.dueDate) throw new Error('expected a row with a due date')
      row.packedQuantity = 99
      row.dueDate.setTime(0)

      // Then the stored row still holds the old values
      const stored = fake.state.itemStocks.find((s) => s.id === 'st_1')
      expect(stored?.packedQuantity).toBe(2)
      expect(stored?.dueDate).toEqual(DUE)
    })
  }

  it('itemStock.create and upsert (no row yet): the returned row is not the stored one', async () => {
    // Given a store with no stock for item_2 or item_3
    const fake = seeded()

    // When two rows are created and the caller changes what came back
    const created = await fake.client.itemStock.create({
      data: { itemId: 'item_2', locationId: 'loc_a', packedQuantity: 1, dueDate: new Date(DUE) },
    })
    const upserted = await fake.client.itemStock.upsert({
      where: { itemId_locationId: { itemId: 'item_3', locationId: 'loc_a' } },
      update: {},
      create: { itemId: 'item_3', locationId: 'loc_a', packedQuantity: 1, dueDate: new Date(DUE) },
    })
    for (const row of [created, upserted]) {
      row.packedQuantity = 99
      row.dueDate?.setTime(0)
    }

    // Then the stored rows still hold what was written
    for (const itemId of ['item_2', 'item_3']) {
      const stored = fake.state.itemStocks.find((s) => s.itemId === itemId)
      expect(stored?.packedQuantity).toBe(1)
      expect(stored?.dueDate).toEqual(DUE)
    }
  })

  const LOCATION_CASES: { name: string; call: (f: Fake) => Promise<LocationLike | null | undefined> }[] = [
    { name: 'location.findUnique', call: (f) => f.client.location.findUnique({ where: { id: 'loc_a' } }) },
    { name: 'location.findFirst', call: (f) => f.client.location.findFirst({ where: { id: 'loc_a' } }) },
    {
      name: 'location.findMany',
      call: async (f) => (await f.client.location.findMany({ where: { id: 'loc_a' } }))[0],
    },
    {
      name: 'location.update',
      call: (f) => f.client.location.update({ where: { id: 'loc_a' }, data: { order: 1 } }),
    },
    {
      name: 'location.upsert (row exists)',
      call: (f) =>
        f.client.location.upsert({
          where: { id: 'loc_a' },
          update: { order: 1 },
          create: { id: 'loc_a', householdId: 'hh_1', name: 'Home', order: 0 },
        }),
    },
  ]

  for (const c of LOCATION_CASES) {
    it(`${c.name}: changing the returned row leaves the stored row alone`, async () => {
      // Given one stored location named Home
      const fake = seeded()

      // When the caller changes the row it got back
      const row = await c.call(fake)
      if (!row?.createdAt) throw new Error('expected a row with createdAt')
      row.name = 'Changed'
      row.createdAt.setTime(0)

      // Then the stored row still holds the old values
      const stored = fake.state.locations.find((l) => l.id === 'loc_a')
      expect(stored?.name).toBe('Home')
      expect(stored?.createdAt).toEqual(DUE)
    })
  }

  it('location.create: the returned row is not the stored one', async () => {
    // Given a store with no loc_b
    const fake = seeded()

    // When it is created and the caller changes what came back
    const row = await fake.client.location.create({
      data: { id: 'loc_b', topLocationId: 'loc_b', householdId: 'hh_1', name: 'Garage', order: 1 },
    })
    row.name = 'Changed'

    // Then the stored row keeps its name
    expect(fake.state.locations.find((l) => l.id === 'loc_b')?.name).toBe('Garage')
  })

  it('a rollback still restores the store after a read inside the transaction', async () => {
    // Given one stored stock row with 2 packed
    const fake = seeded()

    // When a transaction reads it, writes, and then throws
    await expect(
      fake.client.$transaction(async (tx: typeof fake.client) => {
        await tx.itemStock.findUnique({ where: { id: 'st_1' } })
        await tx.itemStock.update({ where: { id: 'st_1' }, data: { packedQuantity: 7 } })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')

    // Then the write is rolled back
    expect(fake.state.itemStocks.find((s) => s.id === 'st_1')?.packedQuantity).toBe(2)
  })
})

// `ItemStock.isActive` (2026-11-26 design). The real column is
// `NOT NULL DEFAULT true`. The fake keeps the value like any other column, but
// it does NOT apply the default, so a writer that forgets the value is visible.
describe('stockFake keeps isActive and adds no default', () => {
  function fresh() {
    const fake = createStockFake()
    fake.reset(
      [{ id: 'loc_a', householdId: 'hh_1' }],
      [makeStock({ id: 'st_off', itemId: 'item_off', locationId: 'loc_a', isActive: false })],
    )
    return fake
  }

  it('a create with no isActive leaves the key out (no default true)', async () => {
    const fake = fresh()
    const row = await fake.client.itemStock.create({ data: { itemId: 'item_1', locationId: 'loc_a' } })
    expect(row.isActive).toBeUndefined()
    expect(Object.keys(fake.state.itemStocks[1] ?? {})).not.toContain('isActive')
  })

  it('a create and an upsert create keep a given false', async () => {
    const fake = fresh()
    await fake.client.itemStock.create({ data: { itemId: 'item_1', locationId: 'loc_a', isActive: false } })
    const up = await fake.client.itemStock.upsert({
      where: { itemId_locationId: { itemId: 'item_2', locationId: 'loc_a' } },
      create: { itemId: 'item_2', locationId: 'loc_a', isActive: false },
      update: {},
    })
    expect(fake.state.itemStocks.find((s) => s.itemId === 'item_1')?.isActive).toBe(false)
    expect(up.isActive).toBe(false)
  })

  it('an update with no isActive keeps the stored value; a boolean replaces it', async () => {
    const fake = fresh()
    const where = { itemId_locationId: { itemId: 'item_off', locationId: 'loc_a' } }
    await fake.client.itemStock.upsert({ where, create: { itemId: 'item_off', locationId: 'loc_a' }, update: { packedQuantity: 2 } })
    expect(fake.state.itemStocks[0]?.isActive).toBe(false)
    await fake.client.itemStock.upsert({ where, create: { itemId: 'item_off', locationId: 'loc_a' }, update: { isActive: true } })
    expect(fake.state.itemStocks[0]?.isActive).toBe(true)
  })

  it('null is refused in a create and in an update, like a NOT NULL column', async () => {
    const fake = fresh()
    await expect(
      fake.client.itemStock.create({ data: { itemId: 'item_1', locationId: 'loc_a', isActive: null } }),
    ).rejects.toThrow(/NOT NULL/)
    await expect(
      fake.client.itemStock.upsert({
        where: { itemId_locationId: { itemId: 'item_off', locationId: 'loc_a' } },
        create: { itemId: 'item_off', locationId: 'loc_a' },
        update: { isActive: null },
      }),
    ).rejects.toThrow(/NOT NULL/)
    expect(fake.state.itemStocks[0]?.isActive).toBe(false)
  })
})

// ── itemStock.updateMany, added for bulk edit (plan 2026-12-05, task A.3) ──
//
// `bulkUpdateItems` writes the "At {location}" fields of many items with ONE
// `itemStock.updateMany({ where: { itemId: { in }, locationId }, data })`.
// The fixture has rows that pass only ONE of the two filters, so a fake (or a
// resolver) that drops either filter changes a row it must not touch.
describe('stockFake itemStock.updateMany', () => {
  const OLD = new Date('2026-01-01T00:00:00.000Z')

  function bulkFake() {
    const fake = createStockFake()
    fake.reset(
      [
        { id: 'loc_a', householdId: 'hh_1' },
        { id: 'loc_b', householdId: 'hh_1' },
      ],
      [
        // picked item, at the location: changes
        makeStock({ id: 'st_1a', itemId: 'item_1', locationId: 'loc_a', targetQuantity: 1 }),
        makeStock({ id: 'st_2a', itemId: 'item_2', locationId: 'loc_a', targetQuantity: 1 }),
        // picked item, OTHER location: stays
        makeStock({ id: 'st_1b', itemId: 'item_1', locationId: 'loc_b', targetQuantity: 1 }),
        // item NOT picked, at the location: stays
        makeStock({ id: 'st_3a', itemId: 'item_3', locationId: 'loc_a', targetQuantity: 1 }),
      ],
    )
    return fake
  }

  it('changes only rows whose item is in the list AND that sit at the location', async () => {
    // Given four rows; two pass both filters
    const fake = bulkFake()

    // When the target of item_1 and item_2 at loc_a is set to 5
    const result = await fake.client.itemStock.updateMany({
      where: { itemId: { in: ['item_1', 'item_2'] }, locationId: 'loc_a' },
      data: { targetQuantity: 5, isActive: false },
    })

    // Then the count is 2, those two rows changed and moved updatedAt
    expect(result).toEqual({ count: 2 })
    const byId = new Map(fake.state.itemStocks.map((s) => [s.id, s]))
    for (const id of ['st_1a', 'st_2a']) {
      expect(byId.get(id)?.targetQuantity, id).toBe(5)
      expect(byId.get(id)?.isActive, id).toBe(false)
      expect(byId.get(id)?.updatedAt.getTime(), id).toBeGreaterThan(OLD.getTime())
    }
    // And the other two kept every value
    for (const id of ['st_1b', 'st_3a']) {
      expect(byId.get(id)?.targetQuantity, id).toBe(1)
      expect(byId.get(id)?.isActive, id).toBeUndefined()
      expect(byId.get(id)?.updatedAt, id).toEqual(OLD)
    }
  })

  it('matching nothing is a count of 0, not an error', async () => {
    const fake = bulkFake()
    const result = await fake.client.itemStock.updateMany({
      where: { itemId: { in: ['item_9'] }, locationId: 'loc_a' },
      data: { targetQuantity: 5 },
    })
    expect(result).toEqual({ count: 0 })
  })

  it('throws on a where key it does not model, even on an empty store', async () => {
    // Given an empty store, so a per-row check would never run
    const fake = createStockFake()

    // When the where names a key the fake does not model
    // Then it throws instead of matching every row
    await expect(
      fake.client.itemStock.updateMany({
        where: { itemId: { in: ['item_1'] }, householdId: 'hh_1' },
        data: { targetQuantity: 5 },
      }),
    ).rejects.toThrow(/does not model: 'householdId'/)
  })

  it('refuses data that would move rows to another item or location', async () => {
    // Many rows moved onto one (item, location) pair would break the unique
    // key, and no bulk write means to move a row.
    const fake = bulkFake()
    await expect(
      fake.client.itemStock.updateMany({
        where: { itemId: { in: ['item_1', 'item_2'] }, locationId: 'loc_a' },
        data: { locationId: 'loc_b' },
      }),
    ).rejects.toThrow(/updateMany does not model/)
    expect(fake.state.itemStocks.find((s) => s.id === 'st_1a')?.locationId).toBe('loc_a')
  })

  it('refuses null for isActive, as for the other writes, even when no row matches', async () => {
    // The `where` matches NO row on purpose. With a matching row the per-row
    // write would refuse the null too, so the up-front check would be unproven.
    // Real Postgres checks the value type before it looks for rows.
    const fake = bulkFake()
    await expect(
      fake.client.itemStock.updateMany({
        where: { itemId: { in: ['item_9'] }, locationId: 'loc_a' },
        data: { isActive: null },
      }),
    ).rejects.toThrow(/NOT NULL/)
  })

  it('findMany also takes itemId as { in: [...] }', async () => {
    // The bulk resolver's "is every item stocked here" read (design check 6)
    const fake = bulkFake()
    const rows = await fake.client.itemStock.findMany({
      where: { itemId: { in: ['item_1', 'item_3'] }, locationId: 'loc_a' },
    })
    expect(rows.map((r) => r.id).sort()).toEqual(['st_1a', 'st_3a'])
  })
})
