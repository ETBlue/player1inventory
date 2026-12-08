import { describe, expect, it } from 'vitest'
import {
  createLocationNoteFake,
  LocationNoteForeignKeyError,
  LocationNoteUniqueError,
  LocationNoteUnsupportedError,
} from './locationNoteFake.js'
import { UnknownWhereKeyError } from './whereKeys.js'

// The rules of `locationNoteFake` (notes plan PR 2, task 2.3), pinned one by
// one. `locationNote.resolver.test.ts` and the checkout tests run on top of
// it, so a rule that is wrong here makes those tests pass against wrong code.

const T0 = new Date('2026-12-01T00:00:00.000Z')
const T1 = new Date('2026-12-02T00:00:00.000Z')

const LOCATIONS = [
  { id: 'loc-a', householdId: 'hh-1' },
  { id: 'loc-b', householdId: 'hh-1' },
  { id: 'loc-c', householdId: 'hh-2' },
]

function note(id: string, locationId: string, targetKey: string, extra: Record<string, unknown> = {}) {
  return { id, locationId, targetKey, text: `text ${id}`, updatedAt: T0, updatedById: 'mia', ...extra }
}

/** Notes at loc-a (location, vendor v1, shelf s1), loc-b (vendor v1), loc-c (location). */
async function seeded() {
  const fake = createLocationNoteFake({ locations: () => LOCATIONS })
  for (const row of [
    note('n-a-loc', 'loc-a', 'location'),
    note('n-a-v1', 'loc-a', 'vendor:v1', { vendorId: 'v1' }),
    note('n-a-s1', 'loc-a', 'shelf:s1', { shelfId: 's1' }),
    note('n-b-v1', 'loc-b', 'vendor:v1', { vendorId: 'v1' }),
    note('n-c-loc', 'loc-c', 'location'),
  ]) {
    await fake.client.create({ data: row })
  }
  return fake
}

function ids(rows: { id: string }[]): string[] {
  return rows.map((r) => r.id).sort()
}

describe('locationNoteFake: the unique key (locationId, targetKey)', () => {
  it('raises P2002 for a second note with the same location and key', async () => {
    const fake = await seeded()
    const error = await fake.client
      .create({ data: note('n-dup', 'loc-a', 'vendor:v1', { vendorId: 'v1' }) })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocationNoteUniqueError)
    expect((error as { code: string }).code).toBe('P2002')
  })

  it('allows the same key at another location', async () => {
    const fake = await seeded()
    await fake.client.create({ data: note('n-c-v1', 'loc-c', 'vendor:v1', { vendorId: 'v1' }) })
    expect(fake.state.rows).toHaveLength(6)
  })

  it('findUnique finds a row by the compound key only', async () => {
    const fake = await seeded()
    const row = await fake.client.findUnique({
      where: { locationId_targetKey: { locationId: 'loc-b', targetKey: 'vendor:v1' } },
    })
    expect(row?.id).toBe('n-b-v1')
    await expect(fake.client.findUnique({ where: { id: 'n-b-v1' } })).rejects.toBeInstanceOf(
      LocationNoteUnsupportedError,
    )
  })

  it('raises P2003 for a location that does not exist', async () => {
    const fake = await seeded()
    await expect(fake.client.create({ data: note('n-x', 'loc-none', 'location') })).rejects.toBeInstanceOf(
      LocationNoteForeignKeyError,
    )
  })

  it('refuses a create without text or updatedAt (NOT NULL, no default)', async () => {
    const fake = await seeded()
    await expect(
      fake.client.create({ data: { id: 'n-x', locationId: 'loc-a', targetKey: 'shelf:none', text: 'x' } }),
    ).rejects.toThrow(/updatedAt/)
    await expect(
      fake.client.create({ data: { id: 'n-y', locationId: 'loc-a', targetKey: 'shelf:none', updatedAt: T0 } }),
    ).rejects.toThrow(/text/)
  })
})

describe('locationNoteFake: where keys', () => {
  it('throws on a where key it does not model, also on an empty store', async () => {
    const fake = createLocationNoteFake({ locations: () => LOCATIONS })
    await expect(fake.client.findMany({ where: { text: 'x' } })).rejects.toBeInstanceOf(UnknownWhereKeyError)
    await expect(fake.client.deleteMany({ where: { userId: 'mia' } })).rejects.toBeInstanceOf(
      UnknownWhereKeyError,
    )
  })

  it('findMany by locationId returns that location only', async () => {
    const fake = await seeded()
    expect(ids(await fake.client.findMany({ where: { locationId: 'loc-a' } }))).toEqual([
      'n-a-loc',
      'n-a-s1',
      'n-a-v1',
    ])
  })

  it('deleteMany by location.householdId deletes that household only', async () => {
    const fake = await seeded()
    const { count } = await fake.client.deleteMany({ where: { location: { householdId: 'hh-1' } } })
    expect(count).toBe(4)
    expect(ids(fake.state.rows)).toEqual(['n-c-loc'])
  })

  it('updateMany and deleteMany match updatedAt by time, so a stale time matches nothing', async () => {
    const fake = await seeded()
    const stale = await fake.client.updateMany({
      where: { id: 'n-a-loc', updatedAt: new Date(T1) },
      data: { text: 'new', updatedAt: T1 },
    })
    expect(stale.count).toBe(0)
    const fresh = await fake.client.updateMany({
      where: { id: 'n-a-loc', updatedAt: new Date(T0) },
      data: { text: 'new', updatedAt: T1 },
    })
    expect(fresh.count).toBe(1)
    expect(fake.state.rows.find((r) => r.id === 'n-a-loc')?.text).toBe('new')
    const deleted = await fake.client.deleteMany({
      where: { locationId: 'loc-a', targetKey: 'vendor:v1', updatedAt: new Date(T1) },
    })
    expect(deleted.count).toBe(0)
  })

  it('refuses an update that changes the key columns', async () => {
    const fake = await seeded()
    await expect(
      fake.client.updateMany({ where: { id: 'n-a-loc' }, data: { targetKey: 'shelf:none' } }),
    ).rejects.toBeInstanceOf(LocationNoteUnsupportedError)
  })
})

describe('locationNoteFake: copies and cascades', () => {
  it('returns copies: changing a returned row leaves the store alone', async () => {
    const fake = await seeded()
    const row = await fake.client.findUnique({
      where: { locationId_targetKey: { locationId: 'loc-a', targetKey: 'location' } },
    })
    if (!row) throw new Error('expected a row')
    row.text = 'changed'
    row.updatedAt.setTime(0)
    const [listed] = await fake.client.findMany({ where: { locationId: 'loc-c' } })
    if (!listed) throw new Error('expected a row')
    listed.text = 'changed'
    const stored = fake.state.rows.find((r) => r.id === 'n-a-loc')
    expect(stored?.text).toBe('text n-a-loc')
    expect(stored?.updatedAt).toEqual(T0)
    expect(fake.state.rows.find((r) => r.id === 'n-c-loc')?.text).toBe('text n-c-loc')
  })

  it('forgetLocations is the cascade from Location', async () => {
    const fake = await seeded()
    fake.forgetLocations(['loc-a'])
    expect(ids(fake.state.rows)).toEqual(['n-b-v1', 'n-c-loc'])
  })

  it('forgetTargets is the cascade from Vendor, Shelf or Recipe: every location, that target only', async () => {
    const fake = await seeded()
    fake.forgetTargets('vendorId', ['v1'])
    expect(ids(fake.state.rows)).toEqual(['n-a-loc', 'n-a-s1', 'n-c-loc'])
  })
})
