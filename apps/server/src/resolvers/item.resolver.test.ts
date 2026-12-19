import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'

// ─── Mock Prisma ─────────────────────────────────────────────────────────────

// Every model here is a plain `vi.fn()` call recorder, and there is NO
// `location` or `itemStock` store on purpose. Until cloud locations PR 5 this
// file registered the stateful fake (src/test/stockFake.ts) because
// `updateItem` mirrored inline stock fields onto `ItemStock`. PR 5 task 3
// deleted that mirror. Leaving the stores here would make a reinstated mirror
// pass quietly; without them it throws `Cannot read properties of undefined`,
// which is what makes the deletion observable.
//
// `user.findUnique` and `householdMember.findUnique` answer the two reads
// `requireCatalogRole` (lib/authz.ts) makes: every caller here is the `owner`
// of `hh_test`. The role checks
// themselves are tested against stateful fakes in
// `catalog-household.resolver.test.ts`, with three people.
//
// `tag.findMany` and `vendor.findMany` answer `requireCatalogIds`: they echo
// back every id asked for, so every tag and vendor id here is the household's.
//
// `itemStock`, `inventoryLog` and `cartItem` have a `findMany` and nothing
// else: `deleteItem` reads the locations of the rows its delete cascades
// into, for its live events (households H3c-2 task D.4). They answer `[]`;
// the events are tested in `catalog-live-publish.resolver.test.ts`. A
// reinstated stock mirror in `updateItem` would write, not read, so it still
// throws here.
//
// `$transaction` runs its callback with this same object as `tx`, and keeps
// nothing aside: there is no store to roll back. `updateItem` writes the item
// and both junction lists in one transaction (owner answer 7A, 2026-11-27).
// The rollback is tested against stateful stores in
// `catalog-live-publish.resolver.test.ts`.
vi.mock('../lib/prisma.js', async () => {
  const echoIds = async ({ where }: { where: { id: { in: string[] } } }) =>
    where.id.in.map((id) => ({ id }))
  const client: Record<string, unknown> = {
    // `ensureHousehold` (via `requireHousehold`) reads the caller's household
    // through their `User` row (decision T14 of the H5b plan).
    user: {
      findUnique: vi.fn(async () => ({ activeHouseholdId: null, householdMemberships: [{ householdId: 'hh_test' }] })),
    },
    householdMember: {
      findUnique: vi.fn(async () => ({ role: 'owner' })),
    },
    tag: { findMany: vi.fn(echoIds) },
    vendor: { findMany: vi.fn(echoIds) },
    item: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    itemTag: {
      count: vi.fn(),
      groupBy: vi.fn(),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    itemVendor: {
      count: vi.fn(),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    recipeItem: {
      count: vi.fn(),
    },
    itemStock: { findMany: vi.fn(async () => []) },
    inventoryLog: { findMany: vi.fn(async () => []) },
    cartItem: { findMany: vi.fn(async () => []) },
  }
  client.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => fn(client)
  return { prisma: client }
})

import { prisma } from '../lib/prisma.js'

const mockPrisma = prisma as unknown as {
  item: {
    findMany: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findUniqueOrThrow: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
  }
  itemTag: {
    count: ReturnType<typeof vi.fn>
    groupBy: ReturnType<typeof vi.fn>
    createMany: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  itemVendor: {
    count: ReturnType<typeof vi.fn>
    createMany: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
  }
  recipeItem: {
    count: ReturnType<typeof vi.fn>
  }
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const now = new Date('2024-01-01T00:00:00.000Z')

function makeItem(overrides: Partial<{
  id: string; name: string; userId: string;
  tagIds: string[]; vendorIds: string[];
  tags: { tagId: string }[]; vendors: { vendorId: string }[];
}> = {}) {
  return {
    id: overrides.id ?? 'item_1',
    name: overrides.name ?? 'Milk',
    packageUnit: null,
    measurementUnit: null,
    amountPerPackage: null,
    targetUnit: 'package',
    consumeAmount: 0,
    estimatedDueDays: null,
    expirationThreshold: null,
    expirationMode: 'disabled',
    wikidataUrl: null,
    description: null,
    userId: overrides.userId ?? 'user_test123',
    createdAt: now,
    updatedAt: now,
    tags: (overrides.tagIds ?? []).map((tagId) => ({ itemId: overrides.id ?? 'item_1', tagId })),
    vendors: (overrides.vendorIds ?? []).map((vendorId) => ({ itemId: overrides.id ?? 'item_1', vendorId })),
    ...overrides,
  }
}

// ─── Test setup ───────────────────────────────────────────────────────────────

let server: ApolloServer<Context>
const ctx: Context = { userId: 'user_test123' }

beforeEach(async () => {
  vi.clearAllMocks()
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function execOp(query: string, variables?: Record<string, unknown>, context = ctx) {
  const r = await server.executeOperation({ query, variables }, { contextValue: context })
  return r.body.kind === 'single' ? r.body.singleResult : null
}

// ─── Item resolvers ───────────────────────────────────────────────────────────

describe('Item resolvers', () => {
  it('user can create an item via GraphQL', async () => {
    // Given Prisma create and findUniqueOrThrow return a valid item
    const item = makeItem({ name: 'Milk' })
    mockPrisma.item.create.mockResolvedValue(item)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(item)

    // When user creates an item
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id name tagIds vendorIds createdAt updatedAt }
      }`,
      { input: { name: 'Milk' } },
    )

    // Then item is returned with its mapped fields
    expect(result?.errors).toBeUndefined()
    const created = result?.data?.createItem as { id: string; name: string; tagIds: string[]; vendorIds: string[] }
    expect(created.name).toBe('Milk')
    expect(created.id).toBe('item_1')
    expect(created.tagIds).toEqual([])
    expect(created.vendorIds).toEqual([])
  })

  it('user can create an item with consumeAmount 1 when the input omits it', async () => {
    // Given Prisma create returns whatever it is handed
    const item = makeItem({ name: 'Milk' })
    mockPrisma.item.create.mockResolvedValue(item)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(item)

    // When user creates an item without supplying consumeAmount
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id }
      }`,
      { input: { name: 'Milk' } },
    )

    // Then the resolver persists 1, matching the local-mode default (designer
    // ruling 2026-08-24) — a new cloud item is valid by nature too
    expect(result?.errors).toBeUndefined()
    expect(mockPrisma.item.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ consumeAmount: 1 }),
      }),
    )
  })

  it('user can create an item with consumeAmount 0 when 0 is supplied explicitly', async () => {
    // Given Prisma create returns whatever it is handed
    const item = makeItem({ name: 'Flour' })
    mockPrisma.item.create.mockResolvedValue(item)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(item)

    // When user creates an item deliberately asking for "no step size"
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id }
      }`,
      { input: { name: 'Flour', consumeAmount: 0 } },
    )

    // Then the 0 survives — the default is applied with `??`, not `||`, so an
    // explicit "no step size" is not silently rewritten to 1
    expect(result?.errors).toBeUndefined()
    expect(mockPrisma.item.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ consumeAmount: 0 }),
      }),
    )
  })

  it('user can create an item with an explicit consumeAmount when one is supplied', async () => {
    // Given Prisma create returns whatever it is handed
    const item = makeItem({ name: 'Rice' })
    mockPrisma.item.create.mockResolvedValue(item)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(item)

    // When user creates an item that does supply consumeAmount
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id }
      }`,
      { input: { name: 'Rice', consumeAmount: 0.5 } },
    )

    // Then the supplied value wins over the 1 default
    expect(result?.errors).toBeUndefined()
    expect(mockPrisma.item.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ consumeAmount: 0.5 }),
      }),
    )
  })

  it('user can create an item with tagIds and vendorIds', async () => {
    // Given an item with associated tags and vendors
    const item = makeItem({ tagIds: ['tag_1'], vendorIds: ['vendor_1'] })
    mockPrisma.item.create.mockResolvedValue(item)
    mockPrisma.itemTag.createMany.mockResolvedValue({ count: 1 })
    mockPrisma.itemVendor.createMany.mockResolvedValue({ count: 1 })
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(item)

    // When creating with tag and vendor ids
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id tagIds vendorIds }
      }`,
      { input: { name: 'Milk', tagIds: ['tag_1'], vendorIds: ['vendor_1'] } },
    )

    // Then junction rows are created and ids are returned
    expect(result?.errors).toBeUndefined()
    const created = result?.data?.createItem as { tagIds: string[]; vendorIds: string[] }
    expect(created.tagIds).toEqual(['tag_1'])
    expect(created.vendorIds).toEqual(['vendor_1'])
    expect(mockPrisma.itemTag.createMany).toHaveBeenCalledWith({
      data: [{ itemId: 'item_1', tagId: 'tag_1' }],
    })
    expect(mockPrisma.itemVendor.createMany).toHaveBeenCalledWith({
      data: [{ itemId: 'item_1', vendorId: 'vendor_1' }],
    })
  })

  it('user can list their items', async () => {
    // Given two items for this user
    const items = [makeItem({ id: 'item_1', name: 'Eggs' }), makeItem({ id: 'item_2', name: 'Butter' })]
    mockPrisma.item.findMany.mockResolvedValue(items)

    // When querying items
    const result = await execOp(`query { items { id name } }`)

    // Then all items are returned
    expect(result?.errors).toBeUndefined()
    const list = result?.data?.items as { id: string; name: string }[]
    expect(list).toHaveLength(2)
    expect(mockPrisma.item.findMany).toHaveBeenCalledWith({
      where: { householdId: 'hh_test' },
      include: { tags: true, vendors: true },
    })
  })

  it('user can fetch a single item by id', async () => {
    // Given an item in the database
    const item = makeItem({ id: 'item_1', name: 'Butter' })
    mockPrisma.item.findFirst.mockResolvedValue(item)

    // When fetching by id
    const result = await execOp(
      `query GetItem($id: ID!) { item(id: $id) { id name } }`,
      { id: 'item_1' },
    )

    // Then the item is returned
    expect(result?.errors).toBeUndefined()
    expect((result?.data?.item as { name: string }).name).toBe('Butter')
    expect(mockPrisma.item.findFirst).toHaveBeenCalledWith({
      where: { id: 'item_1', householdId: 'hh_test' },
      include: { tags: true, vendors: true },
    })
  })

  it('returns null when item is not found', async () => {
    // Given no item exists for the id
    mockPrisma.item.findFirst.mockResolvedValue(null)

    // When fetching a non-existent id
    const result = await execOp(
      `query GetItem($id: ID!) { item(id: $id) { id name } }`,
      { id: 'does_not_exist' },
    )

    // Then null is returned (no error)
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.item).toBeNull()
  })

  it('user can update an item name', async () => {
    // Given an existing item
    const existing = makeItem({ id: 'item_1', name: 'Oil' })
    const updated = makeItem({ id: 'item_1', name: 'Olive Oil' })
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(updated)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(updated)

    // When updating the name
    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id name }
      }`,
      { id: 'item_1', input: { name: 'Olive Oil' } },
    )

    // Then the updated name is returned
    expect(result?.errors).toBeUndefined()
    expect((result?.data?.updateItem as { name: string }).name).toBe('Olive Oil')
  })

  it('updateItem replaces tagIds wholesale when tagIds is provided', async () => {
    // Given an item that already has tags
    const existing = makeItem({ id: 'item_1', tagIds: ['tag_old'] })
    const updated = makeItem({ id: 'item_1', tagIds: ['tag_new'] })
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(updated)
    mockPrisma.itemTag.deleteMany.mockResolvedValue({ count: 1 })
    mockPrisma.itemTag.createMany.mockResolvedValue({ count: 1 })
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(updated)

    // When updating tagIds to a new set
    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id tagIds }
      }`,
      { id: 'item_1', input: { tagIds: ['tag_new'] } },
    )

    // Then old tags are deleted and new tags are inserted
    expect(result?.errors).toBeUndefined()
    expect(mockPrisma.itemTag.deleteMany).toHaveBeenCalledWith({ where: { itemId: 'item_1' } })
    expect(mockPrisma.itemTag.createMany).toHaveBeenCalledWith({
      data: [{ itemId: 'item_1', tagId: 'tag_new' }],
    })
    const upd = result?.data?.updateItem as { tagIds: string[] }
    expect(upd.tagIds).toEqual(['tag_new'])
  })

  it('returns NOT_FOUND when updating a non-existent item', async () => {
    // Given no item for the given id in the caller's household
    mockPrisma.item.findFirst.mockResolvedValue(null)

    // When updating a non-existent item
    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id }
      }`,
      { id: 'does_not_exist', input: { name: 'Anything' } },
    )

    // Then a NOT_FOUND error is returned
    expect(result?.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })

  it('user can delete an item', async () => {
    // Given the item exists (ownership check passes)
    mockPrisma.item.findFirst.mockResolvedValue(makeItem())
    mockPrisma.item.delete.mockResolvedValue(makeItem())

    // When deleting
    const result = await execOp(
      `mutation DeleteItem($id: ID!) { deleteItem(id: $id) }`,
      { id: 'item_1' },
    )

    // Then true is returned
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.deleteItem).toBe(true)
    expect(mockPrisma.item.delete).toHaveBeenCalledWith({ where: { id: 'item_1' } })
  })

  it('deleteItem returns false when item does not exist', async () => {
    // Given item not found for this user
    mockPrisma.item.findFirst.mockResolvedValue(null)

    // When attempting to delete
    const result = await execOp(
      `mutation DeleteItem($id: ID!) { deleteItem(id: $id) }`,
      { id: 'ghost_item' },
    )

    // Then false is returned without error
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.deleteItem).toBe(false)
    expect(mockPrisma.item.delete).not.toHaveBeenCalled()
  })

  it('does not return items belonging to another user', async () => {
    // Given no items for user B
    mockPrisma.item.findMany.mockResolvedValue([])

    // When user B queries items
    const result = await execOp(
      `query { items { id name } }`,
      undefined,
      { userId: 'user_B' },
    )

    // Then an empty list is returned
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.items).toHaveLength(0)
    // (the household stub puts every caller in `hh_test`, so this pins only
    // that the read is filtered by household; the stranger case is in
    // catalog-household.resolver.test.ts)
    expect(mockPrisma.item.findMany).toHaveBeenCalledWith({
      where: { householdId: 'hh_test' },
      include: { tags: true, vendors: true },
    })
  })

  it('rejects unauthenticated requests', async () => {
    // When querying without authentication
    const result = await execOp(
      `query { items { id name } }`,
      undefined,
      { userId: null },
    )

    // Then UNAUTHENTICATED error is returned
    expect(result?.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
  })

  it('itemCountByTag returns count from prisma.itemTag.count', async () => {
    // Given 3 items tagged with tag_1
    mockPrisma.itemTag.count.mockResolvedValue(3)

    // When querying count by tag
    const result = await execOp(
      `query ItemCountByTag($tagId: String!) { itemCountByTag(tagId: $tagId) }`,
      { tagId: 'tag_1' },
    )

    // Then the count is returned
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.itemCountByTag).toBe(3)
    expect(mockPrisma.itemTag.count).toHaveBeenCalledWith({
      where: { tagId: 'tag_1', item: { householdId: 'hh_test' } },
    })
  })

  it('itemCountsByTag returns every group of one prisma.itemTag.groupBy', async () => {
    // Given two tags with items in the household
    mockPrisma.itemTag.groupBy.mockResolvedValue([
      { tagId: 'tag_1', _count: { _all: 3 } },
      { tagId: 'tag_2', _count: { _all: 1 } },
    ])

    // When querying every count
    const result = await execOp(`query ItemCountsByTag { itemCountsByTag { tagId count } }`)

    // Then each group becomes one row, from ONE read scoped to the household
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.itemCountsByTag).toEqual([
      { tagId: 'tag_1', count: 3 },
      { tagId: 'tag_2', count: 1 },
    ])
    expect(mockPrisma.itemTag.groupBy).toHaveBeenCalledTimes(1)
    expect(mockPrisma.itemTag.groupBy).toHaveBeenCalledWith({
      by: ['tagId'],
      where: { item: { householdId: 'hh_test' }, tag: { householdId: 'hh_test' } },
      _count: { _all: true },
    })
    expect(mockPrisma.itemTag.count).not.toHaveBeenCalled()
  })

  it('itemCountByVendor returns count from prisma.itemVendor.count', async () => {
    // Given 2 items from vendor_1
    mockPrisma.itemVendor.count.mockResolvedValue(2)

    // When querying count by vendor
    const result = await execOp(
      `query ItemCountByVendor($vendorId: String!) { itemCountByVendor(vendorId: $vendorId) }`,
      { vendorId: 'vendor_1' },
    )

    // Then the count is returned
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.itemCountByVendor).toBe(2)
    expect(mockPrisma.itemVendor.count).toHaveBeenCalledWith({
      where: { vendorId: 'vendor_1', item: { householdId: 'hh_test' } },
    })
  })

  it('itemCountByRecipe returns count from prisma.recipeItem.count', async () => {
    // Given 4 items in recipe_1
    mockPrisma.recipeItem.count.mockResolvedValue(4)

    // When querying count by recipe
    const result = await execOp(
      `query ItemCountByRecipe($recipeId: String!) { itemCountByRecipe(recipeId: $recipeId) }`,
      { recipeId: 'recipe_1' },
    )

    // Then the count is returned
    expect(result?.errors).toBeUndefined()
    expect(result?.data?.itemCountByRecipe).toBe(4)
    expect(mockPrisma.recipeItem.count).toHaveBeenCalledWith({
      where: { recipeId: 'recipe_1', item: { householdId: 'hh_test' } },
    })
  })

  it('createdAt and updatedAt are ISO strings in the GraphQL response', async () => {
    // Given an item with known date values
    const item = makeItem()
    mockPrisma.item.findMany.mockResolvedValue([item])

    // When querying items
    const result = await execOp(`query { items { createdAt updatedAt } }`)

    // Then dates are returned as ISO strings (satisfying String! contract)
    expect(result?.errors).toBeUndefined()
    const items = result?.data?.items as { createdAt: string; updatedAt: string }[]
    expect(items[0].createdAt).toBe(now.toISOString())
    expect(items[0].updatedAt).toBe(now.toISOString())
  })
})

// ─── description and the wikidataUrl mirror (issue #335) ────────────────────
//
// Both are nullable TEXT columns on `Item`. Issue #335 added `wikidataUrl` and
// `note` (20261008000000_add_item_note_and_wikidata_url); notes PR 1 added
// `description`, and notes PR 8 dropped `note`. Before #335 the cloud schema
// declared neither, so typing either one on the Info tab made the whole save
// fail with a GraphQL validation error. Since catalog templates plan PR L3 the
// Wikidata URL is sent as a link in `links`; the `wikidataUrl` column is only
// the server's mirror of it, and GraphQL no longer has the field.
//
// Every test here asserts on the PAYLOAD handed to Prisma, not only on the
// value GraphQL returns. `mockPrisma.item.create` and `.update` are plain
// recorders whose resolved value is fixed by the test, so a read-back
// assertion alone would pass against a resolver that dropped the field.

describe('Item description and the wikidataUrl mirror', () => {
  it('user can save a description and a Wikidata URL on a new item', async () => {
    // Given a create whose resolved row echoes what the resolver asked for
    const item = {
      ...makeItem({ name: 'Milk' }),
      description: 'buy the 500g pack',
      wikidataUrl: 'https://www.wikidata.org/wiki/Q8495',
    }
    mockPrisma.item.create.mockResolvedValue(item)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(item)

    // When the user creates an item with both fields filled in
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id description }
      }`,
      {
        input: {
          name: 'Milk',
          description: 'buy the 500g pack',
          links: [{ url: 'https://www.wikidata.org/wiki/Q8495' }],
        },
      },
    )

    // Then both reach Prisma (the link list and its mirror column), and the
    // description comes back out through `toGraphQL`
    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.create.mock.calls[0][0].data
    expect(data.description).toBe('buy the 500g pack')
    // Notes PR 8: the `note` column is gone, so nothing writes it.
    expect(Object.keys(data)).not.toContain('note')
    expect(data.wikidataUrl).toBe('https://www.wikidata.org/wiki/Q8495')
    expect(result?.data?.createItem).toMatchObject({ description: 'buy the 500g pack' })
  })

  it('createItem stores NULL, never an empty string, when neither field is given', async () => {
    // Given a create of an item with no description and no Wikidata URL
    const item = makeItem({ name: 'Flour' })
    mockPrisma.item.create.mockResolvedValue(item)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(item)

    // When the user creates it without those two fields
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id description }
      }`,
      { input: { name: 'Flour' } },
    )

    // Then Prisma is handed `undefined`, which it writes as NULL. `''` would
    // be a DIFFERENT stored value — "the user typed a note and cleared it" —
    // and local mode stores "no note" as an absent optional field.
    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.create.mock.calls[0][0].data
    expect(data.description).toBeUndefined()
    expect(data.wikidataUrl).toBeUndefined()
    expect(result?.data?.createItem).toMatchObject({ description: null })
  })

  it('user can save a description and a Wikidata URL on an existing item', async () => {
    // Given an existing item with neither field set
    const existing = makeItem({ id: 'item_1', name: 'Oil' })
    const updated = {
      ...makeItem({ id: 'item_1', name: 'Oil' }),
      description: 'the glass bottle one',
      wikidataUrl: 'https://www.wikidata.org/wiki/Q37562',
    }
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(updated)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(updated)

    // When the user fills both in on the Info tab
    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id description }
      }`,
      {
        id: 'item_1',
        input: {
          description: 'the glass bottle one',
          links: [{ url: 'https://www.wikidata.org/wiki/Q37562' }],
        },
      },
    )

    // Then `buildItemUpdateData` puts both in the update payload
    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.update.mock.calls[0][0].data
    expect(data.description).toBe('the glass bottle one')
    expect(Object.keys(data)).not.toContain('note')
    expect(data.wikidataUrl).toBe('https://www.wikidata.org/wiki/Q37562')
    expect(result?.data?.updateItem).toMatchObject({ description: 'the glass bottle one' })
  })

  it('user can clear a description and a Wikidata URL by sending null', async () => {
    // Given an item that already carries both
    const existing = {
      ...makeItem({ id: 'item_1' }),
      description: 'old note',
      wikidataUrl: 'https://www.wikidata.org/wiki/Q8495',
    }
    const updated = makeItem({ id: 'item_1' })
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(updated)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(updated)

    // When the user empties both fields, so the client sends a null
    // description and an empty link list
    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id description }
      }`,
      { id: 'item_1', input: { description: null, links: [] } },
    )

    // Then the null and the empty list reach Prisma and clear the columns
    // (the mirror becomes null). Coercing them to
    // `undefined` — which is what `strOr` does, and what every other optional
    // field in `buildItemUpdateData` wants — would mean "leave it alone", and
    // the user could never remove a description once saved.
    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.update.mock.calls[0][0].data
    expect(data.description).toBeNull()
    expect(data.links).toEqual([])
    expect(data.wikidataUrl).toBeNull()
  })

  // Bug 2026-12-05 (docs/features/items/2026-12-05-bug-update-item-null-does-not-clear.md):
  // the web clears these three by sending null, and the server turned null
  // into "leave it", so a cloud user could never clear them.
  it('user can clear Amount per Package, Expires in and Warn before by sending null', async () => {
    // Given an item that holds all three
    const existing = {
      ...makeItem({ id: 'item_1' }),
      amountPerPackage: 500,
      estimatedDueDays: 7,
      expirationThreshold: 2,
    }
    const updated = makeItem({ id: 'item_1' })
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(updated)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(updated)

    // When the user empties the three fields, so the client sends nulls
    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id }
      }`,
      { id: 'item_1', input: { amountPerPackage: null, estimatedDueDays: null, expirationThreshold: null } },
    )

    // Then the nulls reach Prisma, which clears the three nullable columns
    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.update.mock.calls[0][0].data
    expect(data.amountPerPackage).toBeNull()
    expect(data.estimatedDueDays).toBeNull()
    expect(data.expirationThreshold).toBeNull()
  })

  it('updateItem leaves the three number settings alone when the input omits them', async () => {
    const existing = { ...makeItem({ id: 'item_1' }), amountPerPackage: 500, estimatedDueDays: 7, expirationThreshold: 2 }
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(existing)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(existing)

    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id }
      }`,
      { id: 'item_1', input: { name: 'Oil' } },
    )

    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.update.mock.calls[0][0].data
    expect(Object.keys(data)).not.toContain('amountPerPackage')
    expect(Object.keys(data)).not.toContain('estimatedDueDays')
    expect(Object.keys(data)).not.toContain('expirationThreshold')
  })

  it('updateItem reads null as "leave it" for the NOT NULL settings', async () => {
    // A NOT NULL column cannot be cleared, and Prisma would refuse a null.
    const existing = makeItem({ id: 'item_1' })
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(existing)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(existing)

    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id }
      }`,
      {
        id: 'item_1',
        input: { name: 'Oil', consumeAmount: null, expirationMode: null, targetUnit: null, consumable: null },
      },
    )

    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.update.mock.calls[0][0].data
    for (const key of ['consumeAmount', 'expirationMode', 'targetUnit', 'consumable']) {
      expect(data[key]).toBeUndefined()
    }
  })

  it('updateItem refuses an unknown expiration mode and writes nothing', async () => {
    // `toExpirationMode` used to cast any string to the Prisma enum, so a
    // bad value reached Postgres and failed there with a raw error.
    mockPrisma.item.findFirst.mockResolvedValue(makeItem({ id: 'item_1' }))

    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id }
      }`,
      { id: 'item_1', input: { expirationMode: 'weekly' } },
    )

    expect(result?.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
    expect(result?.errors?.[0]?.extensions?.reason).toBe('UNKNOWN_EXPIRATION_MODE')
    expect(mockPrisma.item.update).not.toHaveBeenCalled()
  })

  it('createItem refuses an unknown expiration mode and writes nothing', async () => {
    const result = await execOp(
      `mutation CreateItem($input: CreateItemInput!) {
        createItem(input: $input) { id }
      }`,
      { input: { name: 'Flour', expirationMode: 'weekly' } },
    )

    expect(result?.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
    expect(mockPrisma.item.create).not.toHaveBeenCalled()
  })

  it('updateItem still takes the three known expiration modes', async () => {
    for (const [sent, stored] of [
      ['disabled', 'disabled'],
      ['date', 'date'],
      ['days from purchase', 'days_from_purchase'],
    ] as const) {
      vi.clearAllMocks()
      mockPrisma.item.findFirst.mockResolvedValue(makeItem({ id: 'item_1' }))
      mockPrisma.item.update.mockResolvedValue(makeItem({ id: 'item_1' }))
      mockPrisma.item.findUniqueOrThrow.mockResolvedValue(makeItem({ id: 'item_1' }))
      const result = await execOp(
        `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
          updateItem(id: $id, input: $input) { id }
        }`,
        { id: 'item_1', input: { expirationMode: sent } },
      )
      expect(result?.errors).toBeUndefined()
      expect(mockPrisma.item.update.mock.calls[0][0].data.expirationMode).toBe(stored)
    }
  })

  it('updateItem names neither column when the input omits both', async () => {
    // Given an item whose description must survive an unrelated rename
    const existing = makeItem({ id: 'item_1', name: 'Oil' })
    const updated = makeItem({ id: 'item_1', name: 'Olive Oil' })
    mockPrisma.item.findFirst.mockResolvedValue(existing)
    mockPrisma.item.update.mockResolvedValue(updated)
    mockPrisma.item.findUniqueOrThrow.mockResolvedValue(updated)

    // When only the name is sent
    const result = await execOp(
      `mutation UpdateItem($id: ID!, $input: UpdateItemInput!) {
        updateItem(id: $id, input: $input) { id name }
      }`,
      { id: 'item_1', input: { name: 'Olive Oil' } },
    )

    // Then neither key appears in the update payload at all, so an existing
    // description is left alone instead of being overwritten with NULL
    expect(result?.errors).toBeUndefined()
    const data = mockPrisma.item.update.mock.calls[0][0].data
    expect('description' in data).toBe(false)
    expect('wikidataUrl' in data).toBe(false)
  })
})
