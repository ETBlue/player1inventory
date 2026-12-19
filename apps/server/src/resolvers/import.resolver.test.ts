import { beforeAll, beforeEach, afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'

// ─── Mock Prisma ─────────────────────────────────────────────────────────────

// `user.findUnique` answers `requireHousehold` (lib/authz.ts): the caller is a
// member of `hh_test`. The catalog mutations read and write by household
// since households H3a task 3.7. `findUnique` answers the import role gate
// (`requireCatalogRole(ctx, 'manager')`, households H4 task E.3): the caller
// is the `owner`. The role gate itself is tested with real role rows in
// `import-role-gate.resolver.test.ts`.
vi.mock('../lib/prisma.js', () => ({
  prisma: {
    // `ensureHousehold` (via `requireHousehold`) reads the caller's household
    // through their `User` row (decision T14 of the H5b plan).
    user: {
      findUnique: vi.fn(async () => ({ activeHouseholdId: null, householdMemberships: [{ householdId: 'hh_test' }] })),
    },
    householdMember: {
      findUnique: vi.fn(async () => ({ role: 'owner' })),
    },
    item: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    itemTag: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    itemVendor: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    tag: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    tagType: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    vendor: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    recipe: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    recipeItem: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    inventoryLog: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    cart: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    cartItem: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    shelf: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    itemStock: {
      deleteMany: vi.fn(),
      // Kept ARMED so the two "no stock row from the item import" tests can
      // assert `not.toHaveBeenCalled()`. Cloud locations PR 4b deleted the
      // dual-write that used to call it; stock now arrives through
      // `bulkCreateItemStocks` / `bulkUpsertItemStocks`, which this file does
      // not exercise (see `import-itemStock.resolver.test.ts`).
      //
      // Those two assertions are LABELLED NEGATIVE CONTROLS, and they are not
      // the vacuous kind: an armed recorder records, so re-adding a mirror
      // call to either resolver turns both of them red. What they cannot see
      // is WHICH location a row would have landed in — see the long comment
      // above the first of them.
      upsert: vi.fn(),
    },
    location: {
      deleteMany: vi.fn(),
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}))

import { prisma } from '../lib/prisma.js'

const p = prisma as unknown as {
  item: {
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findUniqueOrThrow: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  itemTag: {
    createMany: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  itemVendor: {
    createMany: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  tag: {
    createMany: ReturnType<typeof vi.fn>
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findMany: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
  }
  tagType: {
    createMany: ReturnType<typeof vi.fn>
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findMany: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
  }
  vendor: {
    createMany: ReturnType<typeof vi.fn>
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findMany: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
  }
  recipe: {
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findUniqueOrThrow: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
  }
  recipeItem: {
    createMany: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  inventoryLog: {
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  cart: {
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  cartItem: {
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  shelf: {
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findMany: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  itemStock: {
    deleteMany: ReturnType<typeof vi.fn>
    upsert: ReturnType<typeof vi.fn>
  }
  location: {
    deleteMany: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
  }
  $transaction: ReturnType<typeof vi.fn>
}

// ─── Server ──────────────────────────────────────────────────────────────────

let server: ApolloServer<Context>

beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})

afterAll(async () => {
  await server.stop()
})

// A location row for `p.location.findFirst` to answer with, for ANY id.
//
// The mock is ARMED on purpose even though no test in this file expects it to
// be called any more: the two "no stock row from the item import" tests assert
// `p.location.findFirst` was NOT called, and an armed mock makes that fail with
// "expected not to be called" instead of crashing on an undefined result.
//
// No location ROLE is checked in this file. Since households H3a task 3.5,
// `requireLocationRole` (lib/authz.ts) reads `locationMember`, which this
// mock does not have, so a test that reached
// either would fail with "Cannot read properties of undefined". So NO
// ownership or which-location assertion can fail in this file. Those live in
// `import-itemStock.resolver.test.ts`,
// `import-inventoryLog-location.resolver.test.ts` and the resolver tests that
// use `src/test/stockFake.ts`.
//
// THE SAME IS TRUE OF ACCOUNT OWNERSHIP, for the opposite answer.
// `requireOwnRowOrUnclaimed` (lib/authz.ts) reads `findUnique` first and
// `findFirst` only if that found a row. `ownedDelegates` below arms both to
// `null` for ANY id on all nine `OwnedModel` delegates, so every id this file
// imports reads as UNCLAIMED and the guard returns `'unclaimed'`. `findFirst`
// is armed as well as `findUnique` because the guard reads it second, so a
// test that overrides `findUnique` to say "this id IS taken" must say who
// holds it too — the duplicate-id test overrides both, for that reason. So NO
// ownership assertion can fail in this file either. Those tests live in their
// own files:
//
// - `import-ownership.resolver.test.ts` — Tag, TagType, Vendor, Shelf
// - `import-ownership-item.resolver.test.ts` — Item and Recipe
// - `import-ownership-cart.resolver.test.ts` — Cart and CartItem
// - `import-ownership-log.resolver.test.ts` — InventoryLog
//
// What this file still tests is unchanged: which payload keys each resolver
// hands Prisma, the duplicate-id skip, the purge order, and the two negative
// controls above.
const DEFAULT_LOCATION = { id: 'loc_default', userId: 'user_import_test' }

// The nine models in `OwnedModel` (lib/authz.ts). `Location` and `ItemStock`
// are not among them — they are scoped by `requireLocationRole` instead.
const ownedDelegates: Array<{
  findUnique: ReturnType<typeof vi.fn>
  findFirst: ReturnType<typeof vi.fn>
}> = [
  p.item,
  p.tag,
  p.tagType,
  p.vendor,
  p.recipe,
  p.inventoryLog,
  p.cart,
  p.cartItem,
  p.shelf,
]

beforeEach(() => {
  vi.clearAllMocks()
  p.location.findFirst.mockResolvedValue(DEFAULT_LOCATION)
  p.itemStock.upsert.mockImplementation(async (args: unknown) => args)
  // "Nobody holds this id" for every id. A test that needs the opposite
  // overrides it in its own body, the way `skips duplicate IDs instead of
  // throwing` does with a `mockImplementation` keyed on `args.where.id`.
  for (const delegate of ownedDelegates) {
    delegate.findUnique.mockResolvedValue(null)
    delegate.findFirst.mockResolvedValue(null)
  }
})

// ─── Helpers ─────────────────────────────────────────────────────────────────

const CONTEXT: Context = { userId: 'user_import_test' }

function makeItemInput(overrides: Partial<Record<string, unknown>> & { id: string }) {
  const { id, ...rest } = overrides
  return {
    id,
    name: 'Milk',
    tagIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...rest,
  }
}

function makePrismaItem(id: string, name = 'Milk') {
  return {
    id,
    name,
    targetUnit: 'package',
    consumeAmount: 1,
    expirationMode: 'disabled',
    packageUnit: null,
    measurementUnit: null,
    amountPerPackage: null,
    estimatedDueDays: null,
    expirationThreshold: null,
    wikidataUrl: null,
    description: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    tags: [],
    vendors: [],
  }
}

const BULK_CREATE_ITEMS = `
  mutation BulkCreateItems($items: [ItemInput!]!) {
    bulkCreateItems(items: $items) { id name }
  }
`

const BULK_UPSERT_ITEMS = `
  mutation BulkUpsertItems($items: [ItemInput!]!) {
    bulkUpsertItems(items: $items) { id name }
  }
`

// Issue #335. Separate from BULK_CREATE_ITEMS / BULK_UPSERT_ITEMS above so the
// existing tests keep their narrow selection sets.
const BULK_CREATE_ITEMS_WITH_DESCRIPTION = `
  mutation BulkCreateItems($items: [ItemInput!]!) {
    bulkCreateItems(items: $items) { id description links { url } }
  }
`

const BULK_UPSERT_ITEMS_WITH_DESCRIPTION = `
  mutation BulkUpsertItems($items: [ItemInput!]!) {
    bulkUpsertItems(items: $items) { id description links { url } }
  }
`

const BACKUP_DESCRIPTION = 'buy the 500g pack'
const BACKUP_WIKIDATA_URL = 'https://www.wikidata.org/wiki/Q8495'

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('bulkCreateItems', () => {
  it('user can bulk-create items with original IDs', async () => {
    // Given no existing item
    p.item.findUnique.mockResolvedValue(null)
    const prismaItem = makePrismaItem('item_abc123', 'Milk')
    p.item.create.mockResolvedValue(prismaItem)
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockResolvedValue(prismaItem)

    // When calling bulkCreateItems
    const response = await server.executeOperation(
      {
        query: BULK_CREATE_ITEMS,
        variables: { items: [makeItemInput({ id: 'item_abc123', name: 'Milk' })] },
      },
      { contextValue: CONTEXT },
    )

    // Then the item is returned
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
      const items = response.body.singleResult.data?.bulkCreateItems as Array<{ id: string; name: string }>
      expect(items).toHaveLength(1)
      expect(items[0].id).toBe('item_abc123')
      expect(items[0].name).toBe('Milk')
    }
  })

  it('skips duplicate IDs instead of throwing', async () => {
    // Given item_existing already exists AND IS THE CALLER'S OWN, and
    // item_new exists nowhere.
    //
    // Keyed on the id, not a `mockResolvedValueOnce` queue. The queue this
    // replaces broke when the ownership guard landed (issue #327 task 5):
    // `requireOwnRowOrUnclaimed` calls `item.findUnique` FIRST, so the guard
    // ate the queued `{ id: 'item_existing' }`, read `findFirst` as `null`,
    // and failed the whole mutation with `Forbidden`. The resolver's own skip
    // then received the queued `null`.
    //
    // `findFirst` answers the same way because the guard reads it second to
    // decide ownership. Returning the row there is what says "this existing
    // row is the caller's", which is the case this test has always been
    // about. A guard that read `findFirst` as `null` would mean "somebody
    // else holds that id", and the correct answer to that is `FORBIDDEN`, not
    // a skip — `import-ownership-item.resolver.test.ts` covers it.
    const existingOnly = async (args: { where: { id: string } }) =>
      args.where.id === 'item_existing' ? { id: 'item_existing' } : null
    p.item.findUnique.mockImplementation(existingOnly)
    p.item.findFirst.mockImplementation(existingOnly)
    const prismaItem = makePrismaItem('item_new', 'New Item')
    p.item.create.mockResolvedValue(prismaItem)
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockResolvedValue(prismaItem)

    // When bulk-creating with one conflicting and one new ID
    const response = await server.executeOperation(
      {
        query: BULK_CREATE_ITEMS,
        variables: {
          items: [
            makeItemInput({ id: 'item_existing', name: 'Duplicate' }),
            makeItemInput({ id: 'item_new', name: 'New Item' }),
          ],
        },
      },
      { contextValue: CONTEXT },
    )

    // Then only the new item is returned
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
      const items = response.body.singleResult.data?.bulkCreateItems as Array<{ id: string }>
      expect(items).toHaveLength(1)
      expect(items[0].id).toBe('item_new')
    }
  })

  it("writes imported items into the caller's household, with no userId", async () => {
    // Given a new item
    p.item.findUnique.mockResolvedValue(null)
    const prismaItem = makePrismaItem('item_xyz', 'Eggs')
    p.item.create.mockResolvedValue(prismaItem)
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockResolvedValue(prismaItem)

    // When a different user imports
    const response = await server.executeOperation(
      {
        query: BULK_CREATE_ITEMS,
        variables: { items: [makeItemInput({ id: 'item_xyz', name: 'Eggs' })] },
      },
      { contextValue: { userId: 'new_user' } },
    )

    // Then the import succeeds
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
    }
    // And the row is written into the caller's household. `Item` has no
    // `userId` column since households H3a task 3.14, so the write names none.
    expect(p.item.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ householdId: 'hh_test' }),
    })
    expect(Object.keys(p.item.create.mock.calls[0][0].data)).not.toContain('userId')
  })

  // ── NO STOCK COMES FROM THE ITEM IMPORT (cloud locations PR 4b) ───────────
  //
  // THIS TEST REPLACES `user importing items has each one stocked in their
  // default location`, which asserted the opposite. Until PR 4b both item
  // import resolvers mirrored the payload's inline stock into an `ItemStock`
  // in the CALLER'S DEFAULT location, because the import surface was flat and
  // the cloud pantry reads `ItemStock`. The client now uploads real
  // `ItemStock` rows through `bulkCreateItemStocks` / `bulkUpsertItemStocks`
  // (PR 4a), each row naming its own location. A mirror here would collapse a
  // multi-location pantry onto one location and overwrite those real rows, so
  // writing no stock is now the contract.
  //
  // WHAT THIS FILE CAN AND CANNOT PROVE. Every Prisma model here is a plain
  // `vi.fn()` call recorder, and `p.location.findFirst` answers
  // `DEFAULT_LOCATION` for ANY id (armed in `beforeEach`), so no assertion
  // about WHICH location a row landed in can fail in this file. "This
  // resolver touched `itemStock` not at all" needs no `where` matching, which
  // is exactly what a recorder can carry. The positive half of the contract —
  // each stock row lands in the location its own payload names — is pinned in
  // `import-itemStock.resolver.test.ts` against the stateful fake, whose
  // fixture holds three locations so a hardcoded default is visible.
  it('user importing items gets no stock row from the item import itself', async () => {
    // Given an item to import. Since cloud locations PR 5 the payload CANNOT
    // carry stock values — `ItemInput` no longer declares the five state
    // fields — so there is nothing left for a mirror to read. Until PR 5 this
    // test handed the resolver real quantities to prove it ignored them.
    const prismaItem = makePrismaItem('item_abc123', 'Milk')
    p.item.findUnique.mockResolvedValue(null)
    p.item.create.mockResolvedValue(prismaItem)
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockResolvedValue(prismaItem)

    // When it is imported
    const response = await server.executeOperation(
      {
        query: BULK_CREATE_ITEMS,
        variables: {
          items: [
            makeItemInput({ id: 'item_abc123' }),
          ],
        },
      },
      { contextValue: CONTEXT },
    )

    // Then the item is created and NO `ItemStock` row is written
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
    }
    expect(p.item.create).toHaveBeenCalledTimes(1)
    expect(p.itemStock.upsert).not.toHaveBeenCalled()
    // And the caller's default location is not even looked up. A second,
    // independent guard: `mirrorStockToDefaultLocation` resolved it through
    // `ensureDefaultLocation` (deleted in households H3a), which was this
    // `findFirst`. No other code path in `bulkCreateItems` reads a location.
    expect(p.location.findFirst).not.toHaveBeenCalled()
  })

  it('rejects unauthenticated bulk-create requests', async () => {
    // Given no userId in context
    const response = await server.executeOperation(
      {
        query: BULK_CREATE_ITEMS,
        variables: { items: [makeItemInput({ id: 'item_abc' })] },
      },
      { contextValue: { userId: null } },
    )

    // Then it is rejected with UNAUTHENTICATED
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED')
    }
  })
})

describe('bulkUpsertItems', () => {
  it('user can upsert items — creates if absent, replaces if present', async () => {
    // Given both items upserted successfully
    const item1 = makePrismaItem('item_existing', 'Updated Name')
    const item2 = makePrismaItem('item_new', 'Brand New')
    p.item.upsert.mockResolvedValueOnce(item1).mockResolvedValueOnce(item2)
    p.itemTag.deleteMany.mockResolvedValue({ count: 0 })
    p.itemVendor.deleteMany.mockResolvedValue({ count: 0 })
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockResolvedValueOnce(item1).mockResolvedValueOnce(item2)

    // When upserting both
    const response = await server.executeOperation(
      {
        query: BULK_UPSERT_ITEMS,
        variables: {
          items: [
            makeItemInput({ id: 'item_existing', name: 'Updated Name' }),
            makeItemInput({ id: 'item_new', name: 'Brand New' }),
          ],
        },
      },
      { contextValue: CONTEXT },
    )

    // Then both items are returned
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
      const items = response.body.singleResult.data?.bulkUpsertItems as Array<{ id: string; name: string }>
      expect(items).toHaveLength(2)
      expect(items[0].name).toBe('Updated Name')
      expect(items[1].name).toBe('Brand New')
    }
  })

  // The second half of the PR 4b removal. `bulkCreateItems` and
  // `bulkUpsertItems` each held their OWN byte-identical
  // `mirrorStockToDefaultLocation` call, so one test cannot pin both: with
  // only the create-side test, putting the upsert-side mirror back would stay
  // green. See the long comment above the create-side test for why writing no
  // stock is the contract and for what this file's recorders can prove.
  it('user replacing items gets no stock row from the item import itself', async () => {
    // Given an item to upsert — same shape as `bulkCreateItems` above, and
    // since PR 5 the payload cannot carry stock values at all.
    const prismaItem = makePrismaItem('item_abc123', 'Milk')
    p.item.upsert.mockResolvedValue(prismaItem)
    p.itemTag.deleteMany.mockResolvedValue({ count: 0 })
    p.itemVendor.deleteMany.mockResolvedValue({ count: 0 })
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockResolvedValue(prismaItem)

    // When it is upserted
    const response = await server.executeOperation(
      {
        query: BULK_UPSERT_ITEMS,
        variables: {
          items: [
            makeItemInput({ id: 'item_abc123' }),
          ],
        },
      },
      { contextValue: CONTEXT },
    )

    // Then the item is upserted and NO `ItemStock` row is written
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
    }
    expect(p.item.upsert).toHaveBeenCalledTimes(1)
    expect(p.itemStock.upsert).not.toHaveBeenCalled()
    // And the caller's default location is not even looked up
    expect(p.location.findFirst).not.toHaveBeenCalled()
  })
})

// `clearAllData` used to be tested here, against this file's recording mock.
// Since households H3a task 3.10 it clears a household in an interactive
// transaction and makes "Home" again, so its tests moved to
// `clearAllData.resolver.test.ts`, which runs on `householdWorld`.

// ─── description and the Wikidata link through the import path (issue #335) ──
//
// `ItemInput` declares `description` and `links`, so a cloud backup carries
// them. Issue #335 added `note` and `wikidataUrl`; notes PR 8 removed `note`
// (the web reads an old file's `note` as `description`), and catalog templates
// plan PR L3 removed the `wikidataUrl` input (the web reads an old file's
// `wikidataUrl` as a link). The resolvers write `description` through
// `descriptionForWrite` and the links with their `wikidataUrl` mirror column
// through `itemLinksForWrite`, so these tests assert on the PAYLOAD Prisma
// was handed — a read-back assertion alone would pass against a resolver that
// dropped them, because `p.item.create` is a recorder whose resolved row the
// test supplies.
//
// Each resolver needs its own test. They are separate function bodies with
// separate destructures, so a future `const { description, ...rest }` in one
// of them would leave the other green.

describe('bulkCreateItems — description and the Wikidata link', () => {
  it('user can restore a backup whose item carries a description and a Wikidata URL', async () => {
    // Given no existing item, and a `create` that echoes what it is handed
    // instead of inventing a row
    p.item.findUnique.mockResolvedValue(null)
    p.item.create.mockImplementation(async (args: { data: Record<string, unknown> }) => args.data)
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockImplementation(async () => ({
      ...makePrismaItem('item_note_1', 'Milk'),
      description: BACKUP_DESCRIPTION,
      links: [{ url: BACKUP_WIKIDATA_URL }],
      wikidataUrl: BACKUP_WIKIDATA_URL,
    }))

    // When the backup is restored
    const response = await server.executeOperation(
      {
        query: BULK_CREATE_ITEMS_WITH_DESCRIPTION,
        variables: {
          items: [
            makeItemInput({
              id: 'item_note_1',
              name: 'Milk',
              description: BACKUP_DESCRIPTION,
              links: [{ url: BACKUP_WIKIDATA_URL }],
            }),
          ],
        },
      },
      { contextValue: CONTEXT },
    )

    // Then both values are written, and both come back out
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
      const items = response.body.singleResult.data?.bulkCreateItems as Array<{
        description: string | null
        links: { url: string }[]
      }>
      expect(items[0].description).toBe(BACKUP_DESCRIPTION)
      expect(items[0].links).toEqual([{ url: BACKUP_WIKIDATA_URL }])
    }
    const data = p.item.create.mock.calls[0][0].data
    expect(data.description).toBe(BACKUP_DESCRIPTION)
    // Notes PR 8: the old `note` column is gone, so nothing writes it.
    expect(Object.keys(data)).not.toContain('note')
    expect(data.links).toEqual([{ url: BACKUP_WIKIDATA_URL }])
    expect(data.wikidataUrl).toBe(BACKUP_WIKIDATA_URL)
  })

  it('bulkCreateItems writes no empty string when the backup has no description', async () => {
    // Given a backup item with neither field
    p.item.findUnique.mockResolvedValue(null)
    const prismaItem = makePrismaItem('item_note_2', 'Flour')
    p.item.create.mockResolvedValue(prismaItem)
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockResolvedValue(prismaItem)

    // When it is restored
    const response = await server.executeOperation(
      { query: BULK_CREATE_ITEMS_WITH_DESCRIPTION, variables: { items: [makeItemInput({ id: 'item_note_2' })] } },
      { contextValue: CONTEXT },
    )

    // Then neither key is in the payload, so the column keeps its NULL
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
    }
    const data = p.item.create.mock.calls[0][0].data
    expect(data.description).toBeUndefined()
    expect(data.wikidataUrl).toBeUndefined()
  })
})

describe('bulkUpsertItems — description and the Wikidata link', () => {
  it('user can re-import a backup and keep the description and the Wikidata URL', async () => {
    // Given an upsert that echoes its `create` payload
    p.item.upsert.mockImplementation(async (args: { create: Record<string, unknown> }) => args.create)
    p.itemTag.deleteMany.mockResolvedValue({ count: 0 })
    p.itemVendor.deleteMany.mockResolvedValue({ count: 0 })
    p.itemTag.createMany.mockResolvedValue({ count: 0 })
    p.itemVendor.createMany.mockResolvedValue({ count: 0 })
    p.item.findUniqueOrThrow.mockImplementation(async () => ({
      ...makePrismaItem('item_note_3', 'Milk'),
      description: BACKUP_DESCRIPTION,
      links: [{ url: BACKUP_WIKIDATA_URL }],
      wikidataUrl: BACKUP_WIKIDATA_URL,
    }))

    // When the same backup is imported over an existing database
    const response = await server.executeOperation(
      {
        query: BULK_UPSERT_ITEMS_WITH_DESCRIPTION,
        variables: {
          items: [
            makeItemInput({
              id: 'item_note_3',
              name: 'Milk',
              description: BACKUP_DESCRIPTION,
              links: [{ url: BACKUP_WIKIDATA_URL }],
            }),
          ],
        },
      },
      { contextValue: CONTEXT },
    )

    // Then BOTH halves of the upsert carry the two values. The `update` half
    // is the one that matters on a re-import of an item that already exists —
    // an upsert whose `update` payload dropped them would leave the old row
    // untouched and the test would still see the right values come back if it
    // only read the response.
    expect(response.body.kind).toBe('single')
    if (response.body.kind === 'single') {
      expect(response.body.singleResult.errors).toBeUndefined()
      const items = response.body.singleResult.data?.bulkUpsertItems as Array<{
        description: string | null
        links: { url: string }[]
      }>
      expect(items[0].description).toBe(BACKUP_DESCRIPTION)
      expect(items[0].links).toEqual([{ url: BACKUP_WIKIDATA_URL }])
    }
    const args = p.item.upsert.mock.calls[0][0]
    expect(args.create.description).toBe(BACKUP_DESCRIPTION)
    expect(args.create.links).toEqual([{ url: BACKUP_WIKIDATA_URL }])
    expect(args.create.wikidataUrl).toBe(BACKUP_WIKIDATA_URL)
    expect(args.update.description).toBe(BACKUP_DESCRIPTION)
    expect(args.update.links).toEqual([{ url: BACKUP_WIKIDATA_URL }])
    expect(args.update.wikidataUrl).toBe(BACKUP_WIKIDATA_URL)
  })
})
