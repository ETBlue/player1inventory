import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import type { HouseholdRole } from '../lib/authz.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// Descriptions, notes plan PR 1, task 1.3 (design
// docs/global/notes/2026-12-07-notes-design.md, D1 to D3). Each of the eight
// models answers `description`, and its existing create and update mutations
// take an optional `description`, written through `descriptionForWrite`
// (lib/longText.ts):
//
// - absent keeps the stored text;
// - `''` (or blank) clears it to null;
// - a text is cleaned (`cleanText`: line ends, trim);
// - over 1000 code points is refused with BAD_USER_INPUT, reason
//   TEXT_TOO_LONG, and nothing is written;
// - the role check is the one the mutation already has. One test per role
//   ladder: a household `member` on a catalog row, a location `participant`
//   on `updateLocation`, a household `manager` on `renameHousehold`.
//
// Every fixture row starts WITH a stored description, so "absent keeps it" and
// "absent clears it" give different rows.
//
// The item's description and its `note` mirror (task 1.4) are tested in
// `item-description.resolver.test.ts`.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  const catalog = { scope: 'householdId' as const }

  type Junction = Record<string, unknown>
  // `createRecipe` and `updateRecipe` read and replace these rows; no test
  // here names any.
  const recipeItem = {
    state: { rows: [] as Junction[] },
    client: {
      findMany: async () => [],
      createMany: async ({ data }: { data: Junction[] }) => ({ count: data.length }),
      deleteMany: async () => ({ count: 0 }),
    },
  }

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const recipe = createOwnedRowFake<Row>({
    model: 'Recipe',
    ...catalog,
    relations: () => ({ items: [], groupLines: [] }),
  })
  const tag = createOwnedRowFake<Row>({ model: 'Tag', columns: ['typeId', 'parentId'], ...catalog })
  const tagType = createOwnedRowFake<Row>({ model: 'TagType', ...catalog })
  const vendor = createOwnedRowFake<Row>({ model: 'Vendor', ...catalog })
  const shelf = createOwnedRowFake<Row>({ model: 'Shelf', ...catalog })

  const client: Record<string, unknown> = {
    ...world.client,
    recipe: recipe.client,
    tag: tag.client,
    tagType: tagType.client,
    vendor: vendor.client,
    shelf: {
      ...shelf.client,
      // `createShelf` counts the household's shelves for the new `order`.
      count: async (args: { where?: Record<string, unknown> } = {}) =>
        (await shelf.client.findMany({ where: args.where })).length,
    },
    recipeItem: recipeItem.client,
  }
  const stores = [
    world.users.state,
    world.households.state,
    world.stock.state,
    recipe.state,
    tag.state,
    tagType.state,
    vendor.state,
    shelf.state,
  ] as unknown as Record<string, unknown>[]
  client.$transaction = (arg: unknown) => runInTransaction(stores, client, arg)

  return {
    prisma: {
      ...client,
      $world: world,
      $stores: { recipe, tag, tagType, vendor, shelf },
    },
  }
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

type Row = Record<string, unknown> & { id: string }
type Store = { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $stores: Record<'recipe' | 'tag' | 'tagType' | 'vendor' | 'shelf', Store>
}
const world = handles.$world
const S = handles.$stores

const T = new Date('2026-12-08T00:00:00.000Z')
const STORED = 'Stored text'
const TOO_LONG = 'a'.repeat(1001)

function seed(householdRole: HouseholdRole, locationRole: 'organizer' | 'participant' = 'organizer') {
  world.reset()
  world.stock.reset(
    [
      {
        id: 'loc-kitchen',
        householdId: 'hh-1',
        name: 'Kitchen',
        description: STORED,
        order: 0,
        createdAt: T,
        updatedAt: T,
      },
    ],
    [],
  )
  world.seedHouseholds({
    households: [
      {
        id: 'hh-1',
        name: 'Home',
        description: STORED,
        ownerId: 'owner',
        ownerGoneAt: null,
        stockFreshDays: 1, maxLocationDepth: 4,
        createdAt: T,
        updatedAt: T,
      },
    ],
    householdMembers: [
      { householdId: 'hh-1', userId: 'owner', role: 'owner', joinedAt: T },
      ...(householdRole === 'owner'
        ? []
        : [{ householdId: 'hh-1', userId: 'caller', role: householdRole, joinedAt: T }]),
    ],
    locationMembers: [{ locationId: 'loc-kitchen', userId: 'caller', role: locationRole, createdAt: T }],
  })
  if (householdRole === 'owner') {
    // The caller IS the owner.
    world.households.state.householdMembers = [
      { householdId: 'hh-1', userId: 'caller', role: 'owner', joinedAt: T },
    ]
    world.households.state.households[0]!.ownerId = 'caller'
  }
  const own = { householdId: 'hh-1', name: 'Milk', names: { en: 'Milk' }, description: STORED }
  S.tagType.reset([{ id: 'tt-1', ...own, color: 'blue' }])
  S.tag.reset([{ id: 'tag-1', ...own, typeId: 'tt-1', parentId: null }])
  S.vendor.reset([{ id: 'ven-1', ...own }])
  S.recipe.reset([{ id: 'rec-1', ...own, lastCookedAt: null }])
  S.shelf.reset([
    { id: 'sh-1', ...own, type: 'selection', order: 0, filterConfig: null, itemIds: [], createdAt: T, updatedAt: T },
  ])
}

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})

async function exec(query: string, variables: Record<string, unknown> = {}) {
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId: 'caller' } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  return r.body.singleResult
}

type Result = Awaited<ReturnType<typeof exec>>
const extensionsOf = (result: Result) => result.errors?.[0]?.extensions
const answer = (result: Result, field: string) => result.data?.[field] as { id: string; description: string | null }

// ─── The five catalog models (the item: item-description.resolver.test.ts) ──

interface ModelCase {
  model: keyof typeof S
  id: string
  createField: string
  /** `$description: String` is declared. */
  create: string
  updateField: string
  /** `$id: ID!` and `$description: String` are declared. */
  update: string
  /** The same update with NO description argument at all. */
  updateWithout: string
}

const FIELDS = '{ id description }'
const CV = '($description: String)'
const UV = '($id: ID!, $description: String)'

const cases: ModelCase[] = [
  {
    model: 'tagType',
    id: 'tt-1',
    createField: 'createTagType',
    create: `mutation ${CV} { createTagType(name: "Kind", color: "red", description: $description) ${FIELDS} }`,
    updateField: 'updateTagType',
    update: `mutation ${UV} { updateTagType(id: $id, description: $description) ${FIELDS} }`,
    updateWithout: `mutation { updateTagType(id: "tt-1", name: "Kind") ${FIELDS} }`,
  },
  {
    model: 'tag',
    id: 'tag-1',
    createField: 'createTag',
    create: `mutation ${CV} { createTag(name: "Dairy", typeId: "tt-1", description: $description) ${FIELDS} }`,
    updateField: 'updateTag',
    update: `mutation ${UV} { updateTag(id: $id, description: $description) ${FIELDS} }`,
    updateWithout: `mutation { updateTag(id: "tag-1", name: "Dairy") ${FIELDS} }`,
  },
  {
    model: 'vendor',
    id: 'ven-1',
    createField: 'createVendor',
    create: `mutation ${CV} { createVendor(name: "Shop", description: $description) ${FIELDS} }`,
    updateField: 'updateVendor',
    update: `mutation ${UV} { updateVendor(id: $id, description: $description) ${FIELDS} }`,
    updateWithout: `mutation { updateVendor(id: "ven-1", name: "Shop") ${FIELDS} }`,
  },
  {
    model: 'recipe',
    id: 'rec-1',
    createField: 'createRecipe',
    create: `mutation ${CV} { createRecipe(name: "Toast", description: $description) ${FIELDS} }`,
    updateField: 'updateRecipe',
    update: `mutation ${UV} { updateRecipe(id: $id, description: $description) ${FIELDS} }`,
    updateWithout: `mutation { updateRecipe(id: "rec-1", name: "Toast") ${FIELDS} }`,
  },
  {
    model: 'shelf',
    id: 'sh-1',
    createField: 'createShelf',
    create: `mutation ${CV} { createShelf(name: "Top", type: "selection", description: $description) ${FIELDS} }`,
    updateField: 'updateShelf',
    update: `mutation ${UV} { updateShelf(id: $id, description: $description) ${FIELDS} }`,
    updateWithout: `mutation { updateShelf(id: "sh-1", name: "Top") ${FIELDS} }`,
  },
]

const rowOf = (model: keyof typeof S, id: string) => {
  const row = S[model].state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no ${model} row ${id}`)
  return row
}

describe.each(cases)('descriptions: $model', (c) => {
  beforeEach(() => seed('manager'))

  it(`user can create a ${c.model} with a description, cleaned`, async () => {
    // When a manager creates the row with a description with CR LF and spaces
    const result = await exec(c.create, { description: '  Line one\r\nLine two  ' })

    // Then the cleaned text is stored and answered
    expect(result.errors).toBeUndefined()
    const created = answer(result, c.createField)
    expect(created.description).toBe('Line one\nLine two')
    expect(rowOf(c.model, created.id).description).toBe('Line one\nLine two')
  })

  it(`user can save a ${c.model} description with the name`, async () => {
    // When a manager saves a new description
    const result = await exec(c.update, { id: c.id, description: 'New text' })

    // Then it is stored and answered
    expect(result.errors).toBeUndefined()
    expect(answer(result, c.updateField).description).toBe('New text')
    expect(rowOf(c.model, c.id).description).toBe('New text')
  })

  it(`an update of a ${c.model} without a description keeps the stored one`, async () => {
    const result = await exec(c.updateWithout)

    expect(result.errors).toBeUndefined()
    expect(answer(result, c.updateField).description).toBe(STORED)
    expect(rowOf(c.model, c.id).description).toBe(STORED)
  })

  it(`an empty ${c.model} description clears it to null`, async () => {
    const result = await exec(c.update, { id: c.id, description: '   ' })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id).description).toBeNull()
    expect(answer(result, c.updateField).description).toBeNull()
  })

  it(`a ${c.model} description over 1000 characters is refused, and nothing is written`, async () => {
    const before = structuredClone(S[c.model].state.rows)
    const created = await exec(c.create, { description: TOO_LONG })
    const updated = await exec(c.update, { id: c.id, description: TOO_LONG })

    for (const result of [created, updated]) {
      expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    }
    expect(S[c.model].state.rows).toEqual(before)
  })

  it(`a household member cannot write a ${c.model} description`, async () => {
    // Given a member, who reads the catalog but may not write it
    seed('member')
    const before = structuredClone(S[c.model].state.rows)

    // When they send only a description
    const updated = await exec(c.update, { id: c.id, description: 'Mine now' })
    const created = await exec(c.create, { description: 'Mine now' })

    // Then both are refused, and nothing changes
    for (const result of [created, updated]) {
      expect(extensionsOf(result)?.code).toBe('FORBIDDEN')
    }
    expect(S[c.model].state.rows).toEqual(before)
  })
})

// ─── The household ───────────────────────────────────────────────────────────

const householdRow = () => world.households.state.households.find((h) => h.id === 'hh-1') as Row
const RENAME = `mutation ($name: String!, $description: String) {
  renameHousehold(name: $name, description: $description) { id name description }
}`

describe('descriptions: the household', () => {
  beforeEach(() => seed('owner'))

  it('user can read the household description', async () => {
    const result = await exec('{ household { id description } }')

    expect(result.errors).toBeUndefined()
    expect(answer(result, 'household').description).toBe(STORED)
  })

  it('user can save a household description with the name', async () => {
    const result = await exec(RENAME, { name: 'Home', description: ' Our flat \r\n' })

    expect(result.errors).toBeUndefined()
    expect(answer(result, 'renameHousehold').description).toBe('Our flat')
    expect(householdRow().description).toBe('Our flat')
  })

  it('a rename without a description keeps the stored one', async () => {
    const result = await exec(RENAME, { name: 'The Lin home' })

    expect(result.errors).toBeUndefined()
    expect(householdRow().name).toBe('The Lin home')
    expect(householdRow().description).toBe(STORED)
    expect(answer(result, 'renameHousehold').description).toBe(STORED)
  })

  it('an empty household description clears it to null', async () => {
    const result = await exec(RENAME, { name: 'Home', description: '' })

    expect(result.errors).toBeUndefined()
    expect(householdRow().description).toBeNull()
  })

  it('a household description over 1000 characters is refused, and nothing is written', async () => {
    const result = await exec(RENAME, { name: 'Other', description: TOO_LONG })

    expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    expect(householdRow().name).toBe('Home')
    expect(householdRow().description).toBe(STORED)
  })

  it('a household manager cannot write the household description', async () => {
    seed('manager')

    const result = await exec(RENAME, { name: 'Home', description: 'Mine now' })

    expect(extensionsOf(result)?.code).toBe('FORBIDDEN')
    expect(householdRow().description).toBe(STORED)
  })
})

// ─── The location ────────────────────────────────────────────────────────────

const locationRow = () => world.stock.state.locations.find((l) => l.id === 'loc-kitchen') as unknown as Row
const UPDATE_LOCATION = `mutation ($input: UpdateLocationInput!) {
  updateLocation(id: "loc-kitchen", input: $input) { id name description }
}`

describe('descriptions: a location', () => {
  beforeEach(() => seed('member', 'organizer'))

  it('user can save a location description with the name', async () => {
    const result = await exec(UPDATE_LOCATION, { input: { name: 'Kitchen', description: 'Left of the door' } })

    expect(result.errors).toBeUndefined()
    expect(answer(result, 'updateLocation').description).toBe('Left of the door')
    expect(locationRow().description).toBe('Left of the door')
  })

  it('a location update without a description keeps the stored one', async () => {
    const result = await exec(UPDATE_LOCATION, { input: { name: 'Pantry' } })

    expect(result.errors).toBeUndefined()
    expect(locationRow().name).toBe('Pantry')
    expect(locationRow().description).toBe(STORED)
  })

  it('an empty location description clears it to null', async () => {
    const result = await exec(UPDATE_LOCATION, { input: { description: ' ' } })

    expect(result.errors).toBeUndefined()
    expect(locationRow().description).toBeNull()
  })

  it('a location description over 1000 characters is refused, and nothing is written', async () => {
    const result = await exec(UPDATE_LOCATION, { input: { name: 'Other', description: TOO_LONG } })

    expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    expect(locationRow().name).toBe('Kitchen')
    expect(locationRow().description).toBe(STORED)
  })

  it('user can create a location with a description', async () => {
    const result = await exec(
      'mutation { createLocation(name: "Garage", description: " Cold ") { id description } }',
    )

    expect(result.errors).toBeUndefined()
    const created = answer(result, 'createLocation')
    expect(created.description).toBe('Cold')
    expect((world.stock.state.locations.find((l) => l.id === created.id) as unknown as Row).description).toBe('Cold')
  })

  it('a location participant cannot write the location description', async () => {
    seed('member', 'participant')

    const result = await exec(UPDATE_LOCATION, { input: { description: 'Mine now' } })

    expect(extensionsOf(result)?.code).toBe('FORBIDDEN')
    expect(locationRow().description).toBe(STORED)
  })
})
