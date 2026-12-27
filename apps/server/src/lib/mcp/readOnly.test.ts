import { createRequire } from 'node:module'
import { Kind } from 'graphql'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The read-only proof of the MCP endpoint (MCP plan PR 2b, task 2b.6; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 10, "Read-only,
// three ways"). The second way is in `runQuery.test.ts`; this file holds the
// other two:
//
//   1. every document the tools run is query-only;
//   2. each of the four tools runs once, through the SDK handler, the real
//      `runQuery`, the real schema and the real resolvers, against a Prisma
//      client whose WRITE methods throw. A tool that writes, or a resolver
//      that starts writing inside a query, answers "Internal error" here.
//
// ── THE FIXTURE (TRAP: `ensureHousehold`) ──
//
// MIA has `householdSetupAt` set and a membership in hh_a. Without them,
// `requireHousehold` → `ensureHousehold` would run a first sign-in, which
// WRITES (it makes a household), and the proxy would throw for a reason that
// has nothing to do with the tools. (With the household pin of task 2b.4,
// `ensureHousehold` is not even reached; the fixture does not rely on that.)

const WRITE_METHODS = [
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]
const WRITE_ROOT = ['$executeRaw', '$executeRawUnsafe', '$transaction']

vi.mock('../prisma.js', async () => {
  const { createHouseholdWorld } = await import('../../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../../test/ownedRowFake.js')
  const { createCartFake } = await import('../../test/cartFake.js')
  const { householdMemberRow, householdRow, locationMemberRow } = await import('../../test/householdRows.js')
  const { makeStock } = await import('../../test/stockFake.js')
  const { createNameSuggestionFake } = await import('../../test/nameSuggestionFake.js')

  const T = new Date('2026-11-01T00:00:00.000Z')
  const world = createHouseholdWorld()
  world.stock.reset(
    [{ id: 'loc_home', householdId: 'hh_a', name: 'Home', order: 0, createdAt: T, updatedAt: T }],
    [// `isActive: true` by hand: the fake applies no column default, and
    // `ItemStock.isActive` is non-null in GraphQL.
    makeStock({ id: 'st_milk', itemId: 'milk', locationId: 'loc_home', targetQuantity: 3, refillThreshold: 1, isActive: true })],
  )
  world.seedHouseholds({
    households: [{ ...householdRow('hh_a', 'user_mia'), name: 'The Lin home' }],
    householdMembers: [householdMemberRow('hh_a', 'user_mia', 'owner')],
    locationMembers: [locationMemberRow('loc_home', 'user_mia', 'organizer')],
  })
  world.setActiveHousehold('user_mia', 'hh_a')
  // Two notes at Home (notes plan PR 4): the location note and the Costco
  // cart note, through the real `locationNotes` resolver.
  world.locationNotes.state.rows.push(
    { id: 'n_loc', locationId: 'loc_home', targetKey: 'location', vendorId: null, shelfId: null, recipeId: null, text: 'Fridge is broken', updatedAt: T, updatedById: 'user_mia' },
    { id: 'n_costco', locationId: 'loc_home', targetKey: 'vendor:v_costco', vendorId: 'v_costco', shelfId: null, recipeId: null, text: 'Use the member card', updatedAt: T, updatedById: 'user_mia' },
  )

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const itemVendors = [{ itemId: 'milk', vendorId: 'v_costco' }]
  const item = createOwnedRowFake<Row>({
    model: 'Item',
    scope: 'householdId',
    rows: [
      {
        id: 'milk',
        householdId: 'hh_a',
        name: 'Milk',
        names: { en: 'Milk', tw: '牛奶' },
        packageUnit: 'bottle',
        packageUnitNames: { en: 'bottle' },
        measurementUnit: null,
        measurementUnitNames: {},
        amountPerPackage: null,
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: true,
        expirationMode: 'disabled',
        // Catalog templates plan PR M1: item answers carry tags and links.
        // A link title since catalog templates plan PR L1b.
        links: [{ url: 'https://www.wikidata.org/wiki/Q8495', kind: 'wikidata', title: 'Milk (Q8495)' }],
        createdAt: T,
        updatedAt: T,
      },
      // Catalog templates plan PR N1d: an item with nutrients both ways
      // (EPA and DHA lowers inflammation, the own Histamine raises it). Both
      // names, so list_missing_names does not list it.
      {
        id: 'yogurt',
        householdId: 'hh_a',
        name: 'Yogurt',
        names: { en: 'Yogurt', tw: '優格' },
        packageUnit: 'cup',
        packageUnitNames: { en: 'cup', tw: '杯' },
        measurementUnit: null,
        measurementUnitNames: {},
        amountPerPackage: null,
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: true,
        expirationMode: 'disabled',
        links: [],
        createdAt: T,
        updatedAt: T,
      },
    ],
    relations: (row) => ({
      tags: row.id === 'milk' ? [{ itemId: 'milk', tagId: 't_dairy' }] : [],
      vendors: itemVendors.filter((r) => r.itemId === row.id),
    }),
  })
  // The tag tools (catalog templates plan PR M1): one tag type, one tag with
  // an EN name only, and a pending TW suggestion for it.
  const tagType = createOwnedRowFake<Row>({
    model: 'TagType',
    scope: 'householdId',
    rows: [{ id: 'tt_food', householdId: 'hh_a', name: 'Food', names: { en: 'Food', tw: '食物' }, color: 'blue' }],
  })
  const tag = createOwnedRowFake<Row>({
    model: 'Tag',
    scope: 'householdId',
    rows: [{ id: 't_dairy', householdId: 'hh_a', name: 'Dairy', names: { en: 'Dairy' }, typeId: 'tt_food', parentId: null }],
  })
  const nutrientRows = createOwnedRowFake<Row>({
    model: 'Nutrient',
    scope: 'householdId',
    rows: [
      {
        id: 'nut_h',
        householdId: 'hh_a',
        names: { en: 'Histamine', tw: '組織胺' },
        description: 'We avoid it',
        parentKey: null,
        parentId: null,
        limits: {},
        // A link title since catalog templates plan PR L1b.
        links: [{ url: 'https://example.org/histamine', title: 'Our lab sheet' }],
      },
    ],
  })
  // The nutrient tools (catalog templates plan PR N1d): the reference fake,
  // with an own link that RAISES inflammation (no built-in link does), Milk
  // with EPA and DHA (high) and a DECLINED calcium row, Yogurt both ways.
  const { createReferenceFake } = await import('../../test/referenceFake.js')
  const reference = createReferenceFake({ items: () => item.state.rows as { id: string; householdId: string }[] })
  await reference.client.nutrientEffect.create({
    data: { id: 'ne_h', householdId: 'hh_a', nutrientId: 'nut_h', effectKey: 'inflammation', direction: 'raises' },
  })
  await reference.client.itemNutrient.create({
    data: { itemId: 'milk', nutrientKey: 'epa-dha', level: 'high', amount: 0.3, unit: 'g', basis: '100mL' },
  })
  await reference.client.itemNutrient.create({ data: { itemId: 'milk', nutrientKey: 'calcium', level: 'declined' } })
  await reference.client.itemNutrient.create({ data: { itemId: 'yogurt', nutrientKey: 'epa-dha' } })
  await reference.client.itemNutrient.create({ data: { itemId: 'yogurt', nutrientId: 'nut_h' } })
  const effectRows = createOwnedRowFake<Row>({ model: 'Effect', scope: 'householdId', rows: [] })
  const nameSuggestions = createNameSuggestionFake([
    {
      id: 'ns_1',
      householdId: 'hh_a',
      itemId: null,
      tagId: 't_dairy',
      tagTypeId: null,
      vendorId: null,
      recipeId: null,
      shelfId: null,
      nutrientId: null,
      effectId: null,
      field: 'names',
      lang: 'tw',
      text: '乳製品',
      source: 'mcp',
      suggestedById: 'user_mia',
      state: 'pending',
      rejectedAt: null,
      createdAt: T,
      updatedAt: T,
    },
  ])
  // Reads with `orderBy` or `include`, which ownedRowFake refuses: an empty
  // list is enough for these documents.
  const emptyList = { findMany: async () => [] }
  const vendor = createOwnedRowFake<Row>({
    model: 'Vendor',
    scope: 'householdId',
    rows: [
      {
        id: 'v_costco',
        householdId: 'hh_a',
        name: 'Costco',
        names: { en: 'Costco', tw: '好市多' },
        description: 'The big shop on the hill',
        // Vendor links plan PR V1b, task V1b.7: list_vendors gives the links.
        links: [{ url: 'https://www.costco.com.tw/', kind: 'website', title: 'Costco TW' }],
        // Vendor categories plan PR VC1a, task VC1a.5: list_vendors gives the categories.
        categories: ['warehouse', 'online'],
      },
    ],
  })
  const carts = createCartFake({
    carts: [{ id: 'loc_home:v_costco', locationId: 'loc_home', lastPurchasedAt: null }],
    cartItems: [
      { id: 'ci_1', cartId: 'loc_home:v_costco', itemId: 'milk', quantity: 2, userId: 'user_mia', addedAt: T, updatedAt: T },
    ],
  })

  // Interchangeable groups plan PR G2: one group (Milk counts as 1 bottle
  // each), low at Home, read through the real `itemGroups` and
  // `itemGroupStocks` resolvers.
  const { createItemGroupFake } = await import('../../test/itemGroupFake.js')
  const groups = createItemGroupFake()
  groups.state.groups.push({
    id: 'g_dairy',
    name: 'Dairy drinks',
    names: { en: 'Dairy drinks', tw: '乳品' },
    description: null,
    unit: 'bottle',
    unitNames: { en: 'bottle' },
    householdId: 'hh_a',
    createdAt: T,
    updatedAt: T,
  })
  groups.state.members.push({ groupId: 'g_dairy', itemId: 'milk', countsAs: 1, order: 0, updatedAt: T })
  groups.state.stocks.push({
    id: 'igs_home',
    groupId: 'g_dairy',
    locationId: 'loc_home',
    isActive: true,
    targetQuantity: 4,
    refillThreshold: 2,
    createdAt: T,
    updatedAt: T,
  })

  const client: Record<string, unknown> = {
    ...world.client,
    itemGroup: groups.client.itemGroup,
    itemGroupMember: groups.client.itemGroupMember,
    itemGroupStock: groups.client.itemGroupStock,
    item: item.client,
    vendor: vendor.client,
    cart: carts.client.cart,
    cartItem: carts.client.cartItem,
    tagType: tagType.client,
    tag: tag.client,
    recipe: emptyList,
    shelf: emptyList,
    nutrient: nutrientRows.client,
    effect: effectRows.client,
    referenceOverride: reference.client.referenceOverride,
    nutrientEffect: reference.client.nutrientEffect,
    itemNutrient: reference.client.itemNutrient,
    nameSuggestion: nameSuggestions.client,
  }

  // Every model: its reads pass, its writes throw. Every write method on the
  // root throws too.
  const writes: string[] = []
  const guard = (model: string, target: Record<string, unknown>) =>
    new Proxy(target, {
      get(obj, key) {
        if (typeof key === 'string' && WRITE_METHODS.includes(key)) {
          return () => {
            writes.push(`${model}.${key}`)
            throw new Error(`readOnly.test: ${model}.${key} is a write`)
          }
        }
        return Reflect.get(obj, key)
      },
    })
  const prisma = new Proxy(client, {
    get(obj, key) {
      if (key === '$writes') return writes
      if (typeof key === 'string' && WRITE_ROOT.includes(key)) {
        return () => {
          writes.push(key)
          throw new Error(`readOnly.test: ${key} is a write`)
        }
      }
      const value = Reflect.get(obj, key)
      return value && typeof value === 'object' && typeof key === 'string' ? guard(key, value as Record<string, unknown>) : value
    },
  })
  return { prisma }
})

import { prisma } from '../prisma.js'
import * as documents from './documents.js'
import { createExecutableSchema } from '../../schema/executableSchema.js'
import { createMcpWebHandler } from './handler.js'
import { authInfoOf, rpcBody, rpcRequest } from '../../test/mcpRpc.js'

const writes = (prisma as unknown as { $writes: string[] }).$writes

afterEach(() => {
  vi.restoreAllMocks()
})

describe('every MCP document', () => {
  it('holds query operations only', () => {
    const all = Object.entries(documents)
    // Six documents on 2026-12-07, seven since notes PR 4, nine since catalog
    // templates plan PR M1; the count only proves the loop ran. The new
    // documents must be among them.
    // Twelve since catalog templates plan PR N1d, fourteen since
    // interchangeable groups plan PR G2.
    expect(all.length).toBeGreaterThanOrEqual(14)
    expect(all.map(([name]) => name)).toEqual(
      expect.arrayContaining([
        'LOCATION_NOTES',
        'TAGS',
        'CATALOG_NAMES',
        'NUTRIENTS',
        'EFFECTS',
        'ITEMS_BY_EFFECT',
        'ITEM_GROUPS',
        'ITEM_GROUP_STOCKS',
      ]),
    )
    for (const [name, document] of all) {
      const operations = document.definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION)
      expect(operations.length, name).toBeGreaterThan(0)
      for (const op of operations) expect(op.operation, name).toBe('query')
    }
  })
  it('each one is valid against the schema (catalog templates plan PR N1d)', () => {
    // `runQuery` validates before it runs, so a typo fails the tool call; this
    // finds it before any tool runs. The CommonJS `graphql`, as in runQuery.ts.
    const { validate } = createRequire(import.meta.url)('graphql') as typeof import('graphql')
    const schema = createExecutableSchema()
    for (const [name, document] of Object.entries(documents)) {
      expect(validate(schema, document).map((e) => e.message), name).toEqual([])
    }
  })
})

async function callTool(name: string, args: Record<string, unknown> = {}) {
  const auth = { tokenId: 'tok_1', userId: 'user_mia', householdId: 'hh_a' }
  const response = await createMcpWebHandler().fetch(rpcRequest(1, 'tools/call', { name, arguments: args }), {
    authInfo: authInfoOf(auth),
  })
  return (await rpcBody(response)).result
}

describe('each MCP tool, against a Prisma client whose writes throw', () => {
  it.each([
    ['list_locations', {}, (r: Record<string, unknown>) => expect(r.defaultLocationId).toBe('loc_home')],
    ['list_vendors', {}, (r: Record<string, unknown>) => expect(r.vendors).toEqual([
          {
            id: 'v_costco',
            names: { en: 'Costco', tw: '好市多' },
            description: 'The big shop on the hill',
            links: [{ url: 'https://www.costco.com.tw/', kind: 'website', title: 'Costco TW' }],
            categories: ['warehouse', 'online'],
          },
        ])],
    [
      'get_carts',
      {},
      (r: Record<string, unknown>) => {
        const carts = JSON.stringify(r.carts)
        expect(carts).toContain('"quantity":2')
        // Who added the line and when, through the real `CartItem` field
        // resolvers (`setActiveHousehold` names the User row `user_mia`).
        expect(carts).toContain('"addedBy":{"id":"user_mia","name":"user_mia","deleted":false}')
        expect(carts).toContain('"addedAt":"2026-11-01T00:00:00.000Z"')
        // The notes and the vendor description, through the real
        // `locationNotes` and `Vendor.description` resolvers (notes PR 4).
        expect(r.locationNote).toMatchObject({ text: 'Fridge is broken', updatedAt: '2026-11-01T00:00:00.000Z' })
        expect(carts).toContain('"note":{"text":"Use the member card"')
        expect(carts).toContain('"description":"The big shop on the hill"')
      },
    ],
    [
      'get_shopping_needs',
      { vendorId: 'v_costco' },
      (r: Record<string, unknown>) => {
        expect(JSON.stringify(r.inThisCart)).toContain('"itemId":"milk"')
        // Tags and links (catalog templates plan PR M1), through the real
        // `Item.tagIds` and `Item.links` resolvers.
        expect(JSON.stringify(r.inThisCart)).toContain('"tagIds":["t_dairy"]')
        // The link title through the document's selection (plan PR L1b).
        expect(JSON.stringify(r.inThisCart)).toContain(
          '"links":[{"url":"https://www.wikidata.org/wiki/Q8495","kind":"wikidata","title":"Milk (Q8495)"}]',
        )
        expect(r.locationNote).toMatchObject({ text: 'Fridge is broken' })
        expect(r.cartNote).toMatchObject({ text: 'Use the member card' })
        // Interchangeable groups plan PR G2: the group need and the line's
        // groupId, through the real group resolvers.
        expect(JSON.stringify(r.inThisCart)).toContain('"groupId":"g_dairy"')
        expect(r.groupNeeds).toEqual([
          expect.objectContaining({ groupId: 'g_dairy', status: 'below_refill', onHand: 0, target: 4, refill: 2 }),
        ])
      },
    ],
    [
      'list_tags',
      {},
      (r: Record<string, unknown>) => {
        expect(r.tags).toEqual([
          { id: 't_dairy', names: { en: 'Dairy' }, description: null, typeId: 'tt_food', parentId: null },
        ])
        expect(r.tagTypes).toEqual([{ id: 'tt_food', names: { en: 'Food', tw: '食物' }, description: null }])
      },
    ],
    [
      'list_missing_names',
      {},
      (r: Record<string, unknown>) => {
        // Through the real `nameSuggestions` resolver: the pending mark.
        // Milk's package unit has an EN name only, so its TW name is missing.
        expect(r.missing).toEqual([
          { kind: 'item', targetId: 'milk', field: 'packageUnitNames', lang: 'tw', names: { en: 'bottle' }, pending: false },
          { kind: 'tag', targetId: 't_dairy', field: 'names', lang: 'tw', names: { en: 'Dairy' }, pending: true },
        ])
        expect(r.nextCursor).toBeNull()
      },
    ],
    // ── Catalog templates plan PR N1d: through the real `nutrients`,
    // `effects`, `itemsByEffect` and `Item.nutrients` resolvers. ──
    [
      'list_nutrients',
      {},
      (r: Record<string, unknown>) => {
        const rows = r.nutrients as { ref: string; origin: string; effects: { ref: string; direction: string }[] }[]
        expect(rows.find((n) => n.ref === 'b:epa-dha')?.effects).toEqual(
          expect.arrayContaining([expect.objectContaining({ ref: 'b:epa-dha>inflammation', direction: 'lowers' })]),
        )
        expect(rows.find((n) => n.ref === 'h:nut_h')).toMatchObject({
          origin: 'own',
          effects: [{ ref: 'h:ne_h', direction: 'raises', evidence: 'household' }],
          // The link title through the document's selection (plan PR L1b).
          links: [{ url: 'https://example.org/histamine', kind: 'other', title: 'Our lab sheet' }],
        })
        expect(r.referenceVersion).toBe(1)
      },
    ],
    [
      'list_effects',
      {},
      (r: Record<string, unknown>) => {
        const rows = r.effects as { ref: string; raises: { nutrientRef: string }[] }[]
        expect(rows.find((e) => e.ref === 'b:inflammation')?.raises.map((l) => l.nutrientRef)).toEqual(['h:nut_h'])
      },
    ],
    [
      'get_items_by_effect',
      { picks: [{ effectRef: 'b:inflammation', direction: 'lowers' }], locationId: 'loc_home' },
      (r: Record<string, unknown>) => {
        // The server's groups (`effectGroupsOf`): Milk only lowers, Yogurt goes both ways.
        const main = r.main as { itemId: string; nutrients: { nutrientRef: string }[]; stock: unknown }[]
        const both = r.bothWays as { itemId: string; effects: { raises: { nutrient: { names: unknown } }[] }[] }[]
        expect(main.map((i) => i.itemId)).toEqual(['milk'])
        expect(both.map((i) => i.itemId)).toEqual(['yogurt'])
        expect(both[0]?.effects[0]?.raises[0]?.nutrient.names).toEqual({ en: 'Histamine', tw: '組織胺' })
        // The declined calcium row is not listed.
        expect(main[0]?.nutrients.map((n) => n.nutrientRef)).toEqual(['b:epa-dha'])
        expect(main[0]?.stock).toMatchObject({ target: 3, refillThreshold: 1 })
        expect(r.counts).toMatchObject({ bothWays: 1, hidden: 0 })
      },
    ],
    [
      'get_shopping_needs',
      { vendorId: 'v_costco', effects: [{ effectRef: 'b:inflammation', direction: 'lowers' }] },
      (r: Record<string, unknown>) => {
        expect((r.inThisCart as { itemId: string }[]).map((l) => l.itemId)).toEqual(['milk'])
        expect(r.bothWays).toEqual({ inThisCart: [], lowSoldHereNotInCart: [], lowNoVendorSet: [] })
        expect(JSON.stringify(r.inThisCart)).toContain('"nutrients":[{"nutrientRef":"b:epa-dha","level":"high"')
      },
    ],
  ])('%s answers and writes nothing', async (name, args, check) => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const before = writes.length
    const result = await callTool(name, args)
    // An answer, not an error: a write would have made it "Internal error".
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    check(result.structuredContent)
    expect(writes.slice(before)).toEqual([])
  })
})
