import { ApolloServer } from '@apollo/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { LocationNoteRow } from '../test/locationNoteFake.js'

// The note imports (notes plan PR 3, task 3.2; design
// docs/global/notes/2026-12-07-notes-design.md, section 7.3):
// `bulkCreateLocationNotes` (strategy `skip`) and `bulkUpsertLocationNotes`
// (strategy `replace`).
//
// | Check | Why |
// |---|---|
// | a household `member` is refused before any read | the import role gate (also in `import-role-gate.resolver.test.ts`) |
// | a `viewer` at the location, or a location of another household, refuses the batch | a note is written by a `participant` (L7), in the TARGET household |
// | a target of another household, a missing target, a key `parseNoteTarget` cannot read: SKIPPED | the import rule: an attached id that does not resolve is skipped |
// | create skips a taken key; upsert replaces it | the two strategies |
// | the file's `updatedAt` is kept; the author is the caller | design 7.3 |
// | a text over 1000 code points refuses the batch; a blank text is skipped | the text rule (C2) |
// | one `NOTE` event per location written, none when nothing was written | live updates |
//
// THE FIXTURE (trap T17). ALICE manages hh_home and organizes LOC_A and
// LOC_B. A note for vendor VEN_1 is stored at BOTH locations, and a shelf note
// at LOC_A. So a write that picks the note by vendor only, or by location
// only, changes a note it should not, and a test below sees it. BOB is a
// manager who is only a `viewer` at LOC_A. hh_other holds VEN_X and LOC_X.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const catalog = { scope: 'householdId' as const }
  const vendors = createOwnedRowFake({ model: 'Vendor', ...catalog })
  const shelves = createOwnedRowFake({ model: 'Shelf', ...catalog })
  const recipes = createOwnedRowFake({ model: 'Recipe', ...catalog })
  world.extend({ vendor: vendors.client, shelf: shelves.client, recipe: recipes.client })
  return { prisma: { ...world.client, $world: world, $stores: { vendors, shelves, recipes } } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'

type Store = { reset: (rows?: never[]) => void }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $stores: { vendors: Store; shelves: Store; recipes: Store }
}
const world = handles.$world
const S = handles.$stores

const ALICE = 'user_alice'
const BOB = 'user_bob'
const MIA = 'user_mia'
const HH = 'hh_home'
const HH_OTHER = 'hh_other'
const LOC_A = 'loc_a'
const LOC_B = 'loc_b'
const LOC_X = 'loc_x'
const VEN_1 = 'ven_1'
const VEN_2 = 'ven_2'
const VEN_X = 'ven_x'
const SH_1 = 'sh_1'
const REC_1 = 'rec_1'
const STORED_AT = new Date('2026-11-01T00:00:00.000Z')
const FILE_AT = '2026-10-05T12:00:00.000Z'

function note(id: string, locationId: string, targetKey: string, text: string): LocationNoteRow {
  return {
    id,
    locationId,
    targetKey,
    vendorId: targetKey.startsWith('vendor:') && targetKey !== 'vendor:none' ? targetKey.slice(7) : null,
    shelfId: targetKey.startsWith('shelf:') && targetKey !== 'shelf:none' ? targetKey.slice(6) : null,
    recipeId: null,
    text,
    updatedAt: new Date(STORED_AT),
    updatedById: 'user_old',
  }
}

function seed() {
  world.reset()
  world.stock.reset(
    [
      { id: LOC_A, householdId: HH },
      { id: LOC_B, householdId: HH },
      { id: LOC_X, householdId: HH_OTHER },
    ],
    [],
  )
  world.seedHouseholds({
    households: [householdRow(HH, ALICE), householdRow(HH_OTHER, 'user_stranger')],
    householdMembers: [
      householdMemberRow(HH, ALICE, 'owner'),
      householdMemberRow(HH, BOB, 'manager'),
      householdMemberRow(HH, MIA, 'member'),
      householdMemberRow(HH_OTHER, 'user_stranger', 'owner'),
      // ALICE is in hh_other too, and organizes LOC_X there. So only the
      // household check can refuse LOC_X in an import into hh_home.
      householdMemberRow(HH_OTHER, ALICE, 'manager'),
    ],
    locationMembers: [
      locationMemberRow(LOC_A, ALICE, 'organizer'),
      locationMemberRow(LOC_B, ALICE, 'organizer'),
      locationMemberRow(LOC_X, ALICE, 'organizer'),
      locationMemberRow(LOC_A, BOB, 'viewer'),
      // MIA organizes LOC_A but is only a household `member` (decision O7).
      locationMemberRow(LOC_A, MIA, 'organizer'),
    ],
  })
  for (const person of [ALICE, BOB, MIA]) world.setActiveHousehold(person, HH)
  S.vendors.reset([
    { id: VEN_1, householdId: HH, name: 'Market' },
    { id: VEN_2, householdId: HH, name: 'Bakery' },
    { id: VEN_X, householdId: HH_OTHER, name: 'Their shop' },
  ] as never[])
  S.shelves.reset([{ id: SH_1, householdId: HH, name: 'Fridge' }] as never[])
  S.recipes.reset([{ id: REC_1, householdId: HH, name: 'Soup' }] as never[])
  world.locationNotes.reset([
    note('n_a_ven', LOC_A, `vendor:${VEN_1}`, 'Stored at A'),
    note('n_b_ven', LOC_B, `vendor:${VEN_1}`, 'Stored at B'),
    note('n_a_sh', LOC_A, `shelf:${SH_1}`, 'Shelf at A'),
  ])
}

let events: ChangeEvent[] = []
let unsubscribe: () => void = () => undefined

beforeEach(() => {
  seed()
  events = []
  unsubscribe = liveEvents.subscribe((event) => {
    events.push(event)
  })
})

afterEach(() => {
  unsubscribe()
  vi.restoreAllMocks()
})

const server = new ApolloServer<Context>({ typeDefs, resolvers })

const mutationOf = (field: string) => `mutation M($rows: [LocationNoteInput!]!) {
  ${field}(notes: $rows) { locationId kind targetId text updatedAt updatedBy { userId isMe } }
}`
const CREATE = mutationOf('bulkCreateLocationNotes')
const UPSERT = mutationOf('bulkUpsertLocationNotes')

async function run(query: string, rows: unknown[], userId = ALICE) {
  const contextValue: Context = { userId }
  const res = await server.executeOperation({ query, variables: { rows } }, { contextValue })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

function errorOf(res: { errors?: ReadonlyArray<{ extensions?: Record<string, unknown> }> }) {
  return res.errors?.[0]?.extensions
}

const notes = () => world.locationNotes.state.rows
const noteAt = (locationId: string, targetKey: string) =>
  notes().find((n) => n.locationId === locationId && n.targetKey === targetKey)
const snapshot = () => JSON.stringify(notes())

const row = (locationId: string, targetKey: string, text: string, updatedAt: string | null = FILE_AT) => ({
  locationId,
  targetKey,
  text,
  ...(updatedAt === null ? {} : { updatedAt }),
})

describe.each([
  ['bulkCreateLocationNotes', CREATE],
  ['bulkUpsertLocationNotes', UPSERT],
])('%s', (field, query) => {
  it('a household member is refused, and nothing is written', async () => {
    const before = snapshot()
    const res = await run(query, [row(LOC_A, 'location', 'Hello')], MIA)

    expect(errorOf(res)?.code).toBe('FORBIDDEN')
    expect(snapshot()).toBe(before)
  })

  it('a manager who is only a viewer at the location is refused, and nothing is written', async () => {
    // Given BOB, a household manager (he passes the gate) who is a viewer at
    // LOC_A, and a batch with a good first row
    const before = snapshot()
    const res = await run(query, [row(LOC_A, 'location', 'Hello')], BOB)

    expect(errorOf(res)?.code).toBe('FORBIDDEN')
    expect(snapshot()).toBe(before)
    expect(events).toEqual([])
  })

  it('a location of another household refuses the whole batch', async () => {
    // ALICE organizes LOC_X, but it is in hh_other, not the target
    const before = snapshot()
    const res = await run(query, [row(LOC_A, 'location', 'Hello'), row(LOC_X, 'location', 'There')])

    expect(errorOf(res)?.code).toBe('FORBIDDEN')
    expect(snapshot()).toBe(before)
  })

  it('a new note lands with the file time, the caller as author, and its foreign key', async () => {
    const res = await run(query, [row(LOC_A, `vendor:${VEN_2}`, '  Bring\r\nbags  ')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, `vendor:${VEN_2}`)).toMatchObject({
      text: 'Bring\nbags',
      vendorId: VEN_2,
      shelfId: null,
      recipeId: null,
      updatedById: ALICE,
    })
    expect(noteAt(LOC_A, `vendor:${VEN_2}`)?.updatedAt.toISOString()).toBe(FILE_AT)
    expect(res.data?.[field]).toEqual([
      { locationId: LOC_A, kind: 'VENDOR', targetId: VEN_2, text: 'Bring\nbags', updatedAt: FILE_AT, updatedBy: { userId: ALICE, isMe: true } },
    ])
  })

  it('a row without updatedAt gets the time of the import', async () => {
    const before = Date.now()
    const res = await run(query, [row(LOC_A, 'location', 'Hello', null)])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, 'location')?.updatedAt.getTime()).toBeGreaterThanOrEqual(before)
  })

  it('the location note, a recipe note and the three "none" notes land', async () => {
    const res = await run(query, [
      row(LOC_A, 'location', 'Whole place'),
      row(LOC_A, `recipe:${REC_1}`, 'For soup'),
      row(LOC_A, 'vendor:none', 'No vendor'),
      row(LOC_A, 'shelf:none', 'Unsorted'),
      row(LOC_A, 'recipe:none', 'No recipe'),
    ])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, `recipe:${REC_1}`)?.recipeId).toBe(REC_1)
    for (const key of ['location', 'vendor:none', 'shelf:none', 'recipe:none']) {
      expect(noteAt(LOC_A, key)).toMatchObject({ vendorId: null, shelfId: null, recipeId: null })
    }
  })

  it("a target of another household is skipped, not refused, and the batch's other rows land", async () => {
    const res = await run(query, [row(LOC_A, `vendor:${VEN_X}`, 'Not yours'), row(LOC_A, 'location', 'Hello')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, `vendor:${VEN_X}`)).toBeUndefined()
    expect(noteAt(LOC_A, 'location')?.text).toBe('Hello')
  })

  it('a target no row holds is skipped', async () => {
    const res = await run(query, [row(LOC_A, 'shelf:sh_gone', 'Gone'), row(LOC_A, 'location', 'Hello')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, 'shelf:sh_gone')).toBeUndefined()
    expect(noteAt(LOC_A, 'location')?.text).toBe('Hello')
  })

  it('a key parseNoteTarget cannot read is skipped', async () => {
    // Given three keys no shape matches, and one good row. No row has the
    // key 'location', so a bad key read as a location note shows up.
    const res = await run(query, [
      row(LOC_A, 'aisle:3', 'Bad kind'),
      row(LOC_A, 'vendor:', 'No id'),
      row(LOC_A, 'Location', 'Wrong case'),
      row(LOC_A, `vendor:${VEN_2}`, 'Hello'),
    ])

    // Then only the good row is written, with a key `parseNoteTarget` reads
    expect(res.errors).toBeUndefined()
    expect(notes().map((n) => n.targetKey).sort()).toEqual([
      `shelf:${SH_1}`,
      `vendor:${VEN_1}`,
      `vendor:${VEN_1}`,
      `vendor:${VEN_2}`,
    ])
    expect(noteAt(LOC_A, 'location')).toBeUndefined()
  })

  it('a blank text is skipped: no text is no note', async () => {
    const res = await run(query, [row(LOC_A, 'location', ' \n ')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, 'location')).toBeUndefined()
    expect(events).toEqual([])
  })

  it('a text over 1000 characters refuses the whole batch', async () => {
    const before = snapshot()
    const res = await run(query, [row(LOC_A, 'location', 'Hello'), row(LOC_B, 'location', 'x'.repeat(1001))])

    expect(errorOf(res)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    expect(snapshot()).toBe(before)
  })

  it('a row with an empty locationId refuses the whole batch, with a message about notes', async () => {
    const before = snapshot()
    const res = await run(query, [row(LOC_A, 'location', 'Hello'), row('', 'location', 'Nowhere')])

    expect(errorOf(res)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'IMPORT_NEEDS_LOCATION' })
    expect(res.errors?.[0]?.message).toBe('Every imported location note must name a location.')
    expect(snapshot()).toBe(before)
  })

  it('an updatedAt that is not a time refuses the whole batch', async () => {
    const before = snapshot()
    const res = await run(query, [row(LOC_A, 'location', 'Hello'), row(LOC_B, 'location', 'There', 'yesterday')])

    expect(errorOf(res)?.code).toBe('BAD_USER_INPUT')
    expect(snapshot()).toBe(before)
  })

  it('publishes one NOTE event per location written', async () => {
    const res = await run(query, [
      row(LOC_A, 'location', 'One'),
      row(LOC_A, `vendor:${VEN_2}`, 'Two'),
      row(LOC_B, 'location', 'Three'),
    ])

    expect(res.errors).toBeUndefined()
    expect(events.map((e) => [e.kind, e.locationId]).sort()).toEqual([
      ['NOTE', LOC_A],
      ['NOTE', LOC_B],
    ])
  })

  it('publishes nothing when every row is skipped', async () => {
    const res = await run(query, [row(LOC_A, `vendor:${VEN_X}`, 'Not yours')])

    expect(res.errors).toBeUndefined()
    expect(res.data?.[field]).toEqual([])
    expect(events).toEqual([])
  })
})

// ─── Races after the read ────────────────────────────────────────────────────
//
// The writes are not one transaction. Another write can create the note
// between the read by key and the `create` (P2002), or delete the target
// (P2003). The spy below plays that other write, then fails as Postgres would.

type NoteClient = { create: (args: { data: Record<string, unknown> }) => Promise<unknown> }
const noteClient = () => (prisma as unknown as { locationNote: NoteClient }).locationNote

function raceOnCreate(code: 'P2002' | 'P2003') {
  vi.spyOn(noteClient(), 'create').mockImplementationOnce(async ({ data }) => {
    if (code === 'P2002') {
      world.locationNotes.state.rows.push({
        ...note('n_race', data.locationId as string, data.targetKey as string, 'Written by another tab'),
      })
    }
    throw Object.assign(new Error(code), { code })
  })
}

describe('a race after the read', () => {
  it('create: a note created by another write after the read is kept (P2002 is a skip)', async () => {
    raceOnCreate('P2002')
    const res = await run(CREATE, [row(LOC_A, 'location', 'From the file')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, 'location')?.text).toBe('Written by another tab')
    expect(events).toEqual([])
  })

  it('upsert: a note created by another write after the read is replaced (P2002 is an update)', async () => {
    raceOnCreate('P2002')
    const res = await run(UPSERT, [row(LOC_A, 'location', 'From the file')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, 'location')).toMatchObject({ text: 'From the file', updatedById: ALICE })
    expect(events.map((e) => e.locationId)).toEqual([LOC_A])
  })

  it('upsert: a note deleted between the read and the update is not reported as written', async () => {
    // Given another tab deletes the stored note right after the import read it
    type UpdateMany = (args: { where: Record<string, unknown> }) => Promise<{ count: number }>
    const client = (prisma as unknown as { locationNote: { updateMany: UpdateMany } }).locationNote
    const real = client.updateMany.bind(client)
    vi.spyOn(client, 'updateMany').mockImplementationOnce(async (args) => {
      world.locationNotes.state.rows = world.locationNotes.state.rows.filter((n) => n.id !== 'n_a_ven')
      return real(args)
    })

    // When the import replaces it
    const res = await run(UPSERT, [row(LOC_A, `vendor:${VEN_1}`, 'From the file')])

    // Then nothing is written, answered or published for it
    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, `vendor:${VEN_1}`)).toBeUndefined()
    expect(res.data?.bulkUpsertLocationNotes).toEqual([])
    expect(events).toEqual([])
  })

  it('a target deleted after the checks is skipped (P2003), and the next row lands', async () => {
    raceOnCreate('P2003')
    const res = await run(UPSERT, [row(LOC_A, `vendor:${VEN_2}`, 'Gone'), row(LOC_B, 'location', 'Hello')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, `vendor:${VEN_2}`)).toBeUndefined()
    expect(noteAt(LOC_B, 'location')?.text).toBe('Hello')
  })
})

describe('bulkCreateLocationNotes (strategy skip)', () => {
  it('skips a taken key and keeps the stored note', async () => {
    const res = await run(CREATE, [row(LOC_A, `vendor:${VEN_1}`, 'From the file')])

    expect(res.errors).toBeUndefined()
    expect(res.data?.bulkCreateLocationNotes).toEqual([])
    expect(noteAt(LOC_A, `vendor:${VEN_1}`)).toMatchObject({ text: 'Stored at A', updatedById: 'user_old' })
    expect(events).toEqual([])
  })

  it('two rows with one key in one file: the first one wins', async () => {
    const res = await run(CREATE, [row(LOC_A, 'location', 'First'), row(LOC_A, 'location', 'Second')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, 'location')?.text).toBe('First')
  })
})

describe('bulkUpsertLocationNotes (strategy replace)', () => {
  it('replaces the note at that location only, with the file time and the caller as author', async () => {
    const res = await run(UPSERT, [row(LOC_A, `vendor:${VEN_1}`, 'From the file')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, `vendor:${VEN_1}`)).toMatchObject({ text: 'From the file', updatedById: ALICE })
    expect(noteAt(LOC_A, `vendor:${VEN_1}`)?.updatedAt.toISOString()).toBe(FILE_AT)
    // The same vendor's note at LOC_B and the shelf note at LOC_A stay
    expect(noteAt(LOC_B, `vendor:${VEN_1}`)).toMatchObject({ text: 'Stored at B', updatedById: 'user_old' })
    expect(noteAt(LOC_A, `shelf:${SH_1}`)?.text).toBe('Shelf at A')
    expect(notes()).toHaveLength(3)
  })

  it('two rows with one key in one file: the last one wins', async () => {
    const res = await run(UPSERT, [row(LOC_A, 'location', 'First'), row(LOC_A, 'location', 'Second')])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, 'location')?.text).toBe('Second')
  })

  it('the same text and time as the stored note writes nothing and publishes nothing', async () => {
    const res = await run(UPSERT, [row(LOC_A, `vendor:${VEN_1}`, 'Stored at A', STORED_AT.toISOString())])

    expect(res.errors).toBeUndefined()
    expect(noteAt(LOC_A, `vendor:${VEN_1}`)?.updatedById).toBe('user_old')
    expect(events).toEqual([])
  })
})
