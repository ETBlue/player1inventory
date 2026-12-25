import { describe, expect, it } from 'vitest'
import { defaultLocation, type HouseholdRow, type LocationRow, pickLocation, ToolError } from '../shared.js'
import { listLocations, shapeLocations } from './listLocations.js'

// `list_locations` and the default location rule (MCP plan PR 2b, task 2b.5;
// design M10).

const HOUSEHOLD: HouseholdRow = { id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 }

function loc(id: string, myRole: string | null, lastVisitedAt: string | null): LocationRow {
  return { id, name: `${id} name`, myRole, lastVisitedAt }
}

describe('list_locations', () => {
  it('leaves out a location with no role, and picks the newest visit among the rest', () => {
    // Given three locations: the newest visit is on the one WITHOUT a role
    const rows = [
      loc('loc_old', 'organizer', '2026-12-01T00:00:00.000Z'),
      loc('loc_norole', null, '2026-12-06T00:00:00.000Z'),
      loc('loc_new', 'viewer', '2026-12-05T00:00:00.000Z'),
    ]
    // When the answer is shaped
    const answer = shapeLocations(HOUSEHOLD, rows)
    // Then the no-role row is not listed, and is never the default
    expect(answer).toEqual({
      household: { id: 'hh_a', name: 'The Lin home', description: null },
      defaultLocationId: 'loc_new',
      locations: [
        {
          id: 'loc_old',
          name: 'loc_old name',
          description: null,
          role: 'organizer',
          lastVisitedAt: '2026-12-01T00:00:00.000Z',
          parentId: null,
          path: 'loc_old name',
        },
        {
          id: 'loc_new',
          name: 'loc_new name',
          description: null,
          role: 'viewer',
          lastVisitedAt: '2026-12-05T00:00:00.000Z',
          parentId: null,
          path: 'loc_new name',
        },
      ],
    })
  })

  it('user sees the parent and the path of a sub-location (sub-locations plan PR S1)', () => {
    // Given House › Go bag › Power, and a second top location Car
    const rows = [
      loc('house', 'organizer', null),
      { ...loc('bag', 'organizer', null), parentId: 'house' },
      { ...loc('power', 'organizer', null), parentId: 'bag' },
      loc('car', 'viewer', null),
    ]
    // When the answer is shaped
    const answer = shapeLocations(HOUSEHOLD, rows)
    // Then each location names its parent and its path from the top
    expect(answer.locations.map((l) => [l.id, l.parentId, l.path])).toEqual([
      ['house', null, 'house name'],
      ['bag', 'house', 'house name › bag name'],
      ['power', 'bag', 'house name › bag name › power name'],
      ['car', null, 'car name'],
    ])
  })

  it('user sees the description of the household and of each location (notes plan PR 4)', () => {
    // Given a household description, and one of two locations with one
    const rows = [
      { ...loc('loc_home', 'organizer', null), description: 'The flat on 3rd floor' },
      loc('loc_office', 'viewer', null),
    ]
    const answer = shapeLocations({ ...HOUSEHOLD, description: 'Four people, two cats' }, rows)
    // Then both are given, and null is kept for the one without
    expect(answer.household.description).toBe('Four people, two cats')
    expect(answer.locations.map((l) => [l.id, l.description])).toEqual([
      ['loc_home', 'The flat on 3rd floor'],
      ['loc_office', null],
    ])
  })

  it('runs the household and locations queries', async () => {
    const asked: string[] = []
    const answer = await listLocations(async <T>(doc: { definitions: readonly unknown[] }) => {
      const op = doc.definitions[0] as { name?: { value: string } }
      asked.push(op.name?.value ?? '')
      if (op.name?.value === 'McpHousehold') return { household: HOUSEHOLD } as T
      return { locations: [loc('loc_1', 'organizer', null)] } as T
    })
    expect(asked.sort()).toEqual(['McpHousehold', 'McpLocations'])
    expect(answer.defaultLocationId).toBe('loc_1')
  })
})

describe('defaultLocation', () => {
  it('with no visit, takes the first allowed row in the given order', () => {
    const rows = [loc('loc_b', 'viewer', null), loc('loc_a', 'organizer', null)]
    expect(defaultLocation(rows)?.id).toBe('loc_b')
  })

  it('prefers any visit over the first row', () => {
    const rows = [loc('loc_b', 'viewer', null), loc('loc_a', 'organizer', '2026-01-01T00:00:00.000Z')]
    expect(defaultLocation(rows)?.id).toBe('loc_a')
  })

  it('is undefined with no allowed row', () => {
    expect(defaultLocation([])).toBeUndefined()
  })
})

describe('pickLocation', () => {
  const allowed = [loc('loc_1', 'viewer', null)]

  it('refuses a location the token cannot read', () => {
    expect(() => pickLocation(allowed, 'loc_other', HOUSEHOLD)).toThrow(ToolError)
    expect(() => pickLocation(allowed, 'loc_other', HOUSEHOLD)).toThrow('This token cannot read that location.')
  })

  it('names the household when the token can read no location', () => {
    expect(() => pickLocation([], undefined, HOUSEHOLD)).toThrow(
      'This token can read no location in The Lin home.',
    )
  })

  it('takes the asked location when it is allowed', () => {
    expect(pickLocation(allowed, 'loc_1', HOUSEHOLD).id).toBe('loc_1')
  })
})
