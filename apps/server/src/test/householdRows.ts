// Row builders for `householdWorld.seedHouseholds` (households H3a, task 3.8).
//
// They replaced `derivedRoles.ts` in the resolver tests of stock, logs and
// carts (task 3.8) and of import (task 3.9, which deleted that file).
// `derivedRoles` invented an `organizer` row for every location from
// the location's `userId`, so no role test there was real. With these, every
// role in a fixture is a row the test wrote on purpose, and a test can give a
// second person a different role (plan H3a, rule 10).
//
// Each builder only fills in the columns a test never cares about. They add no
// rule of their own: the foreign keys, the role enums and the one-owner index
// are checked by `householdFake` when the rows are seeded or written.

import type { HouseholdRole, LocationRole } from '@prisma/client'
import type { HouseholdMemberRow, HouseholdRow, LocationMemberRow } from './householdFake.js'

const T = new Date('2026-11-01T00:00:00.000Z')

/**
 * A `Household` row whose owner is `ownerId`. `stockFreshDays` is 1, the
 * column default (MCP plan PR 1c): `householdFake` applies no default for it.
 */
export function householdRow(id: string, ownerId: string): HouseholdRow {
  return { id, name: `${id} name`, description: null, ownerId, ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T }
}

/** A `HouseholdMember` row. */
export function householdMemberRow(
  householdId: string,
  userId: string,
  role: HouseholdRole,
): HouseholdMemberRow {
  return { householdId, userId, role, joinedAt: T }
}

/** A `LocationMember` row. */
export function locationMemberRow(
  locationId: string,
  userId: string,
  role: LocationRole,
): LocationMemberRow {
  return { locationId, userId, role, createdAt: T }
}

/**
 * One household per person, each person its `owner` and the `organizer` of
 * every location listed for them (households H3a task 3.9). The rows for
 * `householdWorld.seedHouseholds`, for fixtures where nobody shares
 * anything: an import test's "the caller" and "a stranger".
 *
 * The location rows themselves live in `stockFake` and must carry the same
 * `householdId`. A location role counts only through the location's
 * household (decision H18), so a location row with no `householdId` gives
 * its organizer nothing.
 *
 * This is what `derivedRoles.ts` used to invent from each location's
 * `userId`, before task 3.9 deleted it. Here every role is a row the test
 * asked for. Do not use it for a ROLE test: add a second person with a
 * different role (plan H3a, rule 10).
 */
export function soloHouseholds(
  people: readonly { userId: string; householdId: string; locationIds: readonly string[] }[],
): {
  households: HouseholdRow[]
  householdMembers: HouseholdMemberRow[]
  locationMembers: LocationMemberRow[]
} {
  return {
    households: people.map((p) => householdRow(p.householdId, p.userId)),
    householdMembers: people.map((p) => householdMemberRow(p.householdId, p.userId, 'owner')),
    locationMembers: people.flatMap((p) =>
      p.locationIds.map((id) => locationMemberRow(id, p.userId, 'organizer')),
    ),
  }
}
