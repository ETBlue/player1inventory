import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context, RequestCache } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { LocationNoteRow } from '../test/locationNoteFake.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'

// `locationNotes` and `setLocationNote` (notes plan PR 2, task 2.5; design
// docs/global/notes/2026-12-07-notes-design.md, section 6.2, decisions L7 and
// L9).
//
// ── THE FIXTURE (trap T17: the fixture must tell places apart) ──
//
// | Person   | Household role      | Role at LOC_A | Role at LOC_B |
// |----------|---------------------|---------------|---------------|
// | ALICE    | hh_home owner       | organizer     | organizer     |
// | BOB      | hh_home member      | participant   | —             |
// | VERA     | hh_home member      | viewer        | —             |
// | MAX      | hh_home manager     | —             | —             |
// | STRANGER | hh_other owner      | —             | —             |
//
// Stored notes, all written at T0 by ALICE:
//
// | Id       | Location | Key            | Why                                          |
// |----------|----------|----------------|----------------------------------------------|
// | n_a_ven  | LOC_A    | vendor:ven_1   | the note a test reads or changes             |
// | n_b_ven  | LOC_B    | vendor:ven_1   | the SAME target at ANOTHER location          |
// | n_a_shf  | LOC_A    | shelf:shelf_1  | ANOTHER target at the SAME location          |
//
// The writes run at T1 (fake timers, `Date` only), so "now" and "the stored
// time" are never the same value by chance.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const vendors = createOwnedRowFake({ model: 'Vendor', scope: 'householdId' })
  const shelves = createOwnedRowFake({ model: 'Shelf', scope: 'householdId' })
  const recipes = createOwnedRowFake({ model: 'Recipe', scope: 'householdId' })
  world.extend({ vendor: vendors.client, shelf: shelves.client, recipe: recipes.client })
  return {
    prisma: { ...world.client, $world: world, $vendors: vendors, $shelves: shelves, $recipes: recipes },
  }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'

type Rows = { state: { rows: Array<Record<string, unknown>> } }
const handles = prisma as unknown as { $world: HouseholdWorld; $vendors: Rows; $shelves: Rows; $recipes: Rows }
const world = handles.$world

const ALICE = 'user_alice'
const BOB = 'user_bob'
const VERA = 'user_vera'
const MAX = 'user_max'
const STRANGER = 'user_stranger'
const LOC_A = 'loc_a'
const LOC_B = 'loc_b'
const LOC_OTHER = 'loc_other'

const T0 = new Date('2026-12-01T08:00:00.000Z')
const T1 = new Date('2026-12-07T10:30:00.000Z')

function userRow(id: string, displayName: string) {
  return {
    id,
    displayName,
    email: `${id}@example.com`,
    lastSeenAt: null,
    deletedAt: null,
    householdSetupAt: T0,
    activeHouseholdId: null,
    locationSort: null,
    createdAt: T0,
    updatedAt: T0,
  }
}

function note(id: string, locationId: string, targetKey: string, text: string, extra: Partial<LocationNoteRow> = {}) {
  return {
    id,
    locationId,
    targetKey,
    vendorId: null,
    shelfId: null,
    recipeId: null,
    text,
    updatedAt: new Date(T0),
    updatedById: ALICE,
    ...extra,
  }
}

function seed() {
  world.reset()
  world.stock.reset(
    [
      { id: LOC_A, householdId: 'hh_home' },
      { id: LOC_B, householdId: 'hh_home' },
      { id: LOC_OTHER, householdId: 'hh_other' },
    ],
    [],
  )
  world.seedHouseholds({
    households: [householdRow('hh_home', ALICE), householdRow('hh_other', STRANGER)],
    householdMembers: [
      householdMemberRow('hh_home', ALICE, 'owner'),
      householdMemberRow('hh_home', BOB, 'member'),
      householdMemberRow('hh_home', VERA, 'member'),
      householdMemberRow('hh_home', MAX, 'manager'),
      householdMemberRow('hh_other', STRANGER, 'owner'),
    ],
    locationMembers: [
      locationMemberRow(LOC_A, ALICE, 'organizer'),
      locationMemberRow(LOC_B, ALICE, 'organizer'),
      locationMemberRow(LOC_A, BOB, 'participant'),
      locationMemberRow(LOC_A, VERA, 'viewer'),
      locationMemberRow(LOC_OTHER, STRANGER, 'organizer'),
    ],
  })
  world.users.state.rows.push(userRow(ALICE, 'Alice'), userRow(BOB, 'Bob'))
  handles.$vendors.state.rows = [
    { id: 'ven_1', householdId: 'hh_home', name: 'Market' },
    { id: 'ven_theirs', householdId: 'hh_other', name: 'Their shop' },
  ]
  handles.$shelves.state.rows = [
    { id: 'shelf_1', householdId: 'hh_home', name: 'Fridge' },
    { id: 'shelf_theirs', householdId: 'hh_other', name: 'Their shelf' },
  ]
  handles.$recipes.state.rows = [
    { id: 'rec_1', householdId: 'hh_home', name: 'Soup' },
    { id: 'rec_theirs', householdId: 'hh_other', name: 'Their soup' },
  ]
  world.locationNotes.reset([
    note('n_a_ven', LOC_A, 'vendor:ven_1', 'Bring bags', { vendorId: 'ven_1' }),
    note('n_b_ven', LOC_B, 'vendor:ven_1', 'Other place', { vendorId: 'ven_1' }),
    note('n_a_shf', LOC_A, 'shelf:shelf_1', 'Top row first', { shelfId: 'shelf_1' }),
  ])
}

let events: ChangeEvent[] = []
let unsubscribe: () => void = () => undefined

beforeEach(() => {
  seed()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T1)
  events = []
  unsubscribe = liveEvents.subscribe((event) => {
    events.push(event)
  })
})

afterEach(() => {
  unsubscribe()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown>, userId: string, requestCache?: RequestCache) {
  const contextValue: Context = { userId, ...(requestCache ? { requestCache } : {}) }
  const res = await server.executeOperation({ query, variables }, { contextValue })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const READ = `query Q($l: ID!) {
  locationNotes(locationId: $l) {
    locationId kind targetId text updatedAt
    updatedBy { userId displayName deleted isMe }
  }
}`

const WRITE = `mutation M($l: ID!, $t: NoteTargetInput!, $text: String!, $base: String) {
  setLocationNote(locationId: $l, target: $t, text: $text, baseUpdatedAt: $base) {
    locationId kind targetId text updatedAt
    updatedBy { userId isMe }
  }
}`

function write(userId: string, vars: { l: string; t: { kind: string; id?: string | null }; text: string; base?: string | null }) {
  return run(WRITE, vars, userId)
}

function stored(locationId: string, targetKey: string): LocationNoteRow | undefined {
  return world.locationNotes.state.rows.find((r) => r.locationId === locationId && r.targetKey === targetKey)
}

function codeOf(result: Awaited<ReturnType<typeof run>>): { code?: unknown; reason?: unknown } {
  const ext = result.errors?.[0]?.extensions
  return { code: ext?.code, reason: ext?.reason }
}

describe('locationNotes', () => {
  it('a stored targetKey it cannot read fails loudly, not as a location note', async () => {
    // Given a row whose key no shape matches (only a bad import could write one)
    world.locationNotes.reset([note('n_bad', LOC_A, 'tag:t1', 'Odd')])
    const result = await run(READ, { l: LOC_A }, VERA, {})
    expect(result.errors?.[0]?.message).toMatch(/tag:t1/)
    expect(result.data ?? null).toBeNull()
  })

  it('location viewer reads the notes of that location only', async () => {
    // Given notes at LOC_A and the same vendor's note at LOC_B
    // When VERA (viewer at LOC_A) reads LOC_A's notes
    const result = await run(READ, { l: LOC_A }, VERA, {})

    // Then she gets LOC_A's two notes, and not LOC_B's
    expect(result.errors).toBeUndefined()
    const notes = (result.data as { locationNotes: Array<Record<string, unknown>> }).locationNotes
    expect(notes.map((n) => n.text).sort()).toEqual(['Bring bags', 'Top row first'])
    const vendorNote = notes.find((n) => n.kind === 'VENDOR')
    expect(vendorNote).toEqual({
      locationId: LOC_A,
      kind: 'VENDOR',
      targetId: 'ven_1',
      text: 'Bring bags',
      updatedAt: T0.toISOString(),
      updatedBy: { userId: ALICE, displayName: 'Alice', deleted: false, isMe: false },
    })
  })

  it('a household manager with no role at the location is refused', async () => {
    const result = await run(READ, { l: LOC_A }, MAX)
    expect(codeOf(result).code).toBe('FORBIDDEN')
  })

  it('a person of another household is refused', async () => {
    const result = await run(READ, { l: LOC_A }, STRANGER)
    expect(codeOf(result).code).toBe('FORBIDDEN')
  })
})

describe('setLocationNote: who may write', () => {
  it('location viewer cannot write a note', async () => {
    const result = await write(VERA, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Hello' })
    expect(codeOf(result).code).toBe('FORBIDDEN')
    expect(stored(LOC_A, 'location')).toBeUndefined()
  })

  it('a household manager with no role at the location cannot write a note', async () => {
    const result = await write(MAX, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Hello' })
    expect(codeOf(result).code).toBe('FORBIDDEN')
    expect(stored(LOC_A, 'location')).toBeUndefined()
  })

  it('user can write the first location note as a participant', async () => {
    // When BOB (participant) writes the first location note at LOC_A
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: '  Back door sticks \r\n' })

    // Then the cleaned text is stored with the server time and BOB as author
    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      setLocationNote: {
        locationId: LOC_A,
        kind: 'LOCATION',
        targetId: null,
        text: 'Back door sticks',
        updatedAt: T1.toISOString(),
        updatedBy: { userId: BOB, isMe: true },
      },
    })
    expect(stored(LOC_A, 'location')).toMatchObject({
      text: 'Back door sticks',
      updatedAt: T1,
      updatedById: BOB,
      vendorId: null,
      shelfId: null,
      recipeId: null,
    })
  })

  it('user can change a vendor note as an organizer, and the same note at another location stays', async () => {
    const result = await write(ALICE, {
      l: LOC_A,
      t: { kind: 'VENDOR', id: 'ven_1' },
      text: 'Bring two bags',
      base: T0.toISOString(),
    })
    expect(result.errors).toBeUndefined()
    expect(stored(LOC_A, 'vendor:ven_1')).toMatchObject({ id: 'n_a_ven', text: 'Bring two bags', updatedAt: T1 })
    expect(stored(LOC_B, 'vendor:ven_1')).toMatchObject({ text: 'Other place', updatedAt: T0 })
    expect(stored(LOC_A, 'shelf:shelf_1')).toMatchObject({ text: 'Top row first', updatedAt: T0 })
  })
})

describe('setLocationNote: the target', () => {
  it("another household's vendor is refused with FORBIDDEN", async () => {
    const result = await write(ALICE, { l: LOC_A, t: { kind: 'VENDOR', id: 'ven_theirs' }, text: 'x' })
    expect(codeOf(result).code).toBe('FORBIDDEN')
    expect(stored(LOC_A, 'vendor:ven_theirs')).toBeUndefined()
  })

  it('a vendor id no row holds is refused with BAD_USER_INPUT', async () => {
    const result = await write(ALICE, { l: LOC_A, t: { kind: 'VENDOR', id: 'ven_gone' }, text: 'x' })
    expect(codeOf(result).code).toBe('BAD_USER_INPUT')
    expect(stored(LOC_A, 'vendor:ven_gone')).toBeUndefined()
  })

  it('user can write the No vendor note (a vendor target with no id)', async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'VENDOR', id: null }, text: 'Any shop is fine' })
    expect(result.errors).toBeUndefined()
    expect((result.data as { setLocationNote: { kind: string; targetId: unknown } }).setLocationNote).toMatchObject({
      kind: 'VENDOR',
      targetId: null,
    })
    expect(stored(LOC_A, 'vendor:none')).toMatchObject({ text: 'Any shop is fine', vendorId: null })
  })

  it('a shelf note and a recipe note carry their foreign key', async () => {
    await write(BOB, { l: LOC_A, t: { kind: 'SHELF', id: null }, text: 'Unsorted things' })
    await write(BOB, { l: LOC_A, t: { kind: 'RECIPE', id: 'rec_1' }, text: 'Half salt' })
    expect(stored(LOC_A, 'shelf:none')).toMatchObject({ shelfId: null, recipeId: null })
    expect(stored(LOC_A, 'recipe:rec_1')).toMatchObject({ recipeId: 'rec_1', vendorId: null, shelfId: null })
  })

  it('user can write a note for a real shelf, and the row carries the shelf id', async () => {
    // Given the shelf note at LOC_A is "Top row first" (T0)
    const result = await write(BOB, {
      l: LOC_A,
      t: { kind: 'SHELF', id: 'shelf_1' },
      text: 'Top row only',
      base: T0.toISOString(),
    })
    expect(result.errors).toBeUndefined()
    expect((result.data as { setLocationNote: { kind: string; targetId: unknown } }).setLocationNote).toMatchObject({
      kind: 'SHELF',
      targetId: 'shelf_1',
    })
    expect(stored(LOC_A, 'shelf:shelf_1')).toMatchObject({ text: 'Top row only', shelfId: 'shelf_1' })
  })

  it("another household's shelf or recipe is refused with FORBIDDEN", async () => {
    const shelf = await write(ALICE, { l: LOC_A, t: { kind: 'SHELF', id: 'shelf_theirs' }, text: 'x' })
    const recipe = await write(ALICE, { l: LOC_A, t: { kind: 'RECIPE', id: 'rec_theirs' }, text: 'x' })
    expect(codeOf(shelf).code).toBe('FORBIDDEN')
    expect(codeOf(recipe).code).toBe('FORBIDDEN')
    expect(stored(LOC_A, 'shelf:shelf_theirs')).toBeUndefined()
    expect(stored(LOC_A, 'recipe:rec_theirs')).toBeUndefined()
  })

  it('a target deleted between the check and the write (P2003) is BAD_USER_INPUT', async () => {
    // Given the vendor is deleted after requireCatalogIds passed: the create
    // hits the foreign key
    vi.spyOn(world.client.locationNote, 'create').mockRejectedValueOnce(
      Object.assign(new Error('Foreign key constraint failed'), { code: 'P2003' }),
    )
    const result = await write(BOB, { l: LOC_A, t: { kind: 'RECIPE', id: 'rec_1' }, text: 'Half salt' })
    expect(codeOf(result)).toEqual({ code: 'BAD_USER_INPUT', reason: 'NOTE_TARGET_GONE' })
    expect(events).toEqual([])
  })

  it('a missing text argument is a validation error, not a clear', async () => {
    const result = await run(
      `mutation M($l: ID!, $t: NoteTargetInput!) { setLocationNote(locationId: $l, target: $t) { text } }`,
      { l: LOC_A, t: { kind: 'VENDOR', id: 'ven_1' } },
      BOB,
    )
    expect(result.errors?.[0]?.extensions?.code).toBe('GRAPHQL_VALIDATION_FAILED')
    expect(stored(LOC_A, 'vendor:ven_1')?.text).toBe('Bring bags')
  })

  it('a location target with an id is refused with BAD_USER_INPUT', async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION', id: 'ven_1' }, text: 'x' })
    expect(codeOf(result).code).toBe('BAD_USER_INPUT')
  })
})

describe('setLocationNote: the text and the base time', () => {
  it('a stale baseUpdatedAt is refused with NOTE_CHANGED, and nothing changes', async () => {
    const result = await write(BOB, {
      l: LOC_A,
      t: { kind: 'VENDOR', id: 'ven_1' },
      text: 'Mine',
      base: '2026-11-30T00:00:00.000Z',
    })
    expect(codeOf(result)).toEqual({ code: 'BAD_USER_INPUT', reason: 'NOTE_CHANGED' })
    expect(stored(LOC_A, 'vendor:ven_1')).toMatchObject({ text: 'Bring bags', updatedAt: T0 })
    expect(events).toEqual([])
  })

  it('no baseUpdatedAt while a note exists is NOTE_CHANGED (someone wrote the first note meanwhile)', async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'VENDOR', id: 'ven_1' }, text: 'Mine' })
    expect(codeOf(result).reason).toBe('NOTE_CHANGED')
    expect(stored(LOC_A, 'vendor:ven_1')?.text).toBe('Bring bags')
  })

  it('a baseUpdatedAt for a note that is gone is NOTE_CHANGED', async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Mine', base: T0.toISOString() })
    expect(codeOf(result).reason).toBe('NOTE_CHANGED')
    expect(stored(LOC_A, 'location')).toBeUndefined()
  })

  it('a write that loses a race after the read gets NOTE_CHANGED, not a lost update', async () => {
    // Given another write changes the note between this write's read and its update
    const realFindUnique = world.client.locationNote.findUnique
    vi.spyOn(world.client.locationNote, 'findUnique').mockImplementationOnce(async (args) => {
      const row = await realFindUnique(args)
      const live = stored(LOC_A, 'vendor:ven_1')
      if (live) live.updatedAt = new Date('2026-12-05T00:00:00.000Z')
      return row
    })

    // When BOB writes with the time he saw
    const result = await write(BOB, {
      l: LOC_A,
      t: { kind: 'VENDOR', id: 'ven_1' },
      text: 'Mine',
      base: T0.toISOString(),
    })

    // Then the conditional update matches no row, and the other write stays
    expect(codeOf(result).reason).toBe('NOTE_CHANGED')
    expect(stored(LOC_A, 'vendor:ven_1')?.text).toBe('Bring bags')
  })

  it('the same text writes nothing, keeps updatedAt and publishes nothing', async () => {
    const result = await write(BOB, {
      l: LOC_A,
      t: { kind: 'VENDOR', id: 'ven_1' },
      text: ' Bring bags\n',
      base: T0.toISOString(),
    })
    expect(result.errors).toBeUndefined()
    expect((result.data as { setLocationNote: { updatedAt: string } }).setLocationNote.updatedAt).toBe(
      T0.toISOString(),
    )
    expect(stored(LOC_A, 'vendor:ven_1')).toMatchObject({ updatedAt: T0, updatedById: ALICE })
    expect(events).toEqual([])
  })

  it('user can clear a note with an empty text; the answer is null and the other notes stay', async () => {
    const result = await write(BOB, {
      l: LOC_A,
      t: { kind: 'VENDOR', id: 'ven_1' },
      text: '   ',
      base: T0.toISOString(),
    })
    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({ setLocationNote: null })
    expect(stored(LOC_A, 'vendor:ven_1')).toBeUndefined()
    expect(stored(LOC_B, 'vendor:ven_1')?.text).toBe('Other place')
    expect(stored(LOC_A, 'shelf:shelf_1')?.text).toBe('Top row first')
  })

  it('clearing a note that does not exist writes nothing and answers null', async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: '' })
    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({ setLocationNote: null })
    expect(events).toEqual([])
  })

  it('a text over 1000 characters is refused with TEXT_TOO_LONG', async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'a'.repeat(1001) })
    expect(codeOf(result)).toEqual({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
    expect(stored(LOC_A, 'location')).toBeUndefined()
  })

  it('a P2002 from two first writes at once becomes NOTE_CHANGED', async () => {
    // Given another first write lands between this write's read and its create
    vi.spyOn(world.client.locationNote, 'create').mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    )
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Mine' })
    expect(codeOf(result)).toEqual({ code: 'BAD_USER_INPUT', reason: 'NOTE_CHANGED' })
    expect(events).toEqual([])
  })

  it('a baseUpdatedAt that is not a time is refused with BAD_USER_INPUT', async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Mine', base: 'yesterday' })
    expect(codeOf(result).code).toBe('BAD_USER_INPUT')
  })
})

// `notesDeletedWith` (notes design gap G7): how many notes a delete would
// remove, for the delete confirms. MAX is a household manager with NO role
// at any location, so every count below comes from locations MAX cannot
// read: a count limited to the caller's locations would answer 0.
describe('notesDeletedWith', () => {
  const COUNT = `query C($kind: NoteTargetKind!, $id: ID!) { notesDeletedWith(kind: $kind, id: $id) }`

  function count(userId: string, kind: string, id: string) {
    return run(COUNT, { kind, id }, userId)
  }

  function value(result: Awaited<ReturnType<typeof run>>): unknown {
    expect(result.errors).toBeUndefined()
    return (result.data as { notesDeletedWith: number }).notesDeletedWith
  }

  it('household manager gets the vendor notes of every location, also where they have no role', async () => {
    // Given ven_1 has a note at LOC_A and one at LOC_B, and MAX has no role at either
    // When MAX asks how many notes deleting ven_1 removes
    // Then both count
    expect(value(await count(MAX, 'VENDOR', 'ven_1'))).toBe(2)
  })

  it('counts a shelf and a recipe by their own column only', async () => {
    // Given a recipe note at LOC_B and a "none" recipe note (no recipe id)
    world.locationNotes.state.rows.push(
      note('n_b_rec', LOC_B, 'recipe:rec_1', 'Big pot', { recipeId: 'rec_1' }),
      note('n_b_recnone', LOC_B, 'recipe:none', 'Unsorted ones'),
    )
    expect(value(await count(MAX, 'SHELF', 'shelf_1'))).toBe(1)
    expect(value(await count(MAX, 'RECIPE', 'rec_1'))).toBe(1)
  })

  it('a row with no note answers 0', async () => {
    world.locationNotes.reset([])
    expect(value(await count(MAX, 'VENDOR', 'ven_1'))).toBe(0)
  })

  it('counts every note at a location for a location delete', async () => {
    // Given LOC_A holds a vendor note and a shelf note, LOC_B one vendor note
    world.locationNotes.state.rows.push(note('n_a_loc', LOC_A, 'location', 'Lock the door'))
    expect(value(await count(MAX, 'LOCATION', LOC_A))).toBe(3)
    expect(value(await count(MAX, 'LOCATION', LOC_B))).toBe(1)
  })

  it('does not count a note at another household location', async () => {
    // Given a bad stored row: a note about ven_1 at the other household's location
    world.locationNotes.state.rows.push(note('n_other', LOC_OTHER, 'vendor:ven_1', 'Odd', { vendorId: 'ven_1' }))
    expect(value(await count(MAX, 'VENDOR', 'ven_1'))).toBe(2)
  })

  it('household member is refused, as for the delete', async () => {
    // BOB is a participant at LOC_A, but only a household member
    expect(codeOf(await count(BOB, 'VENDOR', 'ven_1')).code).toBe('FORBIDDEN')
    expect(codeOf(await count(BOB, 'LOCATION', LOC_A)).code).toBe('FORBIDDEN')
  })

  it("another household's id is refused", async () => {
    expect(codeOf(await count(MAX, 'VENDOR', 'ven_theirs')).code).toBe('FORBIDDEN')
    expect(codeOf(await count(MAX, 'SHELF', 'shelf_theirs')).code).toBe('FORBIDDEN')
    expect(codeOf(await count(MAX, 'RECIPE', 'rec_theirs')).code).toBe('FORBIDDEN')
    expect(codeOf(await count(MAX, 'LOCATION', LOC_OTHER)).code).toBe('FORBIDDEN')
    // The other household's owner cannot count ours either
    expect(codeOf(await count(STRANGER, 'VENDOR', 'ven_1')).code).toBe('FORBIDDEN')
    expect(codeOf(await count(STRANGER, 'LOCATION', LOC_A)).code).toBe('FORBIDDEN')
  })

  it('an id no row holds: BAD_USER_INPUT for a catalog row, FORBIDDEN for a location', async () => {
    expect(codeOf(await count(MAX, 'VENDOR', 'ven_gone')).code).toBe('BAD_USER_INPUT')
    expect(codeOf(await count(MAX, 'LOCATION', 'loc_gone')).code).toBe('FORBIDDEN')
  })

  it('publishes nothing', async () => {
    await count(MAX, 'VENDOR', 'ven_1')
    expect(events).toEqual([])
  })
})
