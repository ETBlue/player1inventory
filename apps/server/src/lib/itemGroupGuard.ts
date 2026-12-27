// The race guard of the interchangeable groups (design 2026-12-26, 3.6; plan
// PR G1a, task G1a.4). A copy of the notes guard
// (resolvers/locationNote.resolver.ts): every save of a group, a member row
// or a group stock row sends `baseUpdatedAt`, the `updatedAt` the screen
// showed. The server writes with a conditional `updateMany` (or `deleteMany`)
// whose `where` holds that time, inside the transaction. When no row
// matches, the save is refused with `ITEM_GROUP_CHANGED` and writes nothing.
// Never an upsert.
//
// `baseTimeOf` is copied from the notes resolver, not shared, so the notes
// code does not change in this PR.
import { GraphQLError } from 'graphql'

/** `extensions.reason` when a group, member or group stock row changed after the screen loaded it. */
export const ITEM_GROUP_CHANGED = 'ITEM_GROUP_CHANGED'

export function itemGroupChanged(): GraphQLError {
  return new GraphQLError(
    'This interchangeable group changed after it was loaded. Load it again and retry.',
    { extensions: { code: 'BAD_USER_INPUT', reason: ITEM_GROUP_CHANGED } },
  )
}

/**
 * Thrown inside a transaction when a conditional write matched no row, so the
 * transaction rolls back; the resolver turns it into `itemGroupChanged()`.
 */
export class ItemGroupLostRace extends Error {
  constructor() {
    super('ItemGroupLostRace')
  }
}

/**
 * The time of `baseUpdatedAt`, or `null` for "there was no row" (only
 * `setItemGroupStock` accepts that). A value that is not an ISO 8601 time is
 * refused with BAD_USER_INPUT.
 */
export function baseTimeOf(baseUpdatedAt: string | null | undefined): number | null {
  if (baseUpdatedAt == null) return null
  const time = Date.parse(baseUpdatedAt)
  if (Number.isNaN(time)) {
    throw new GraphQLError('baseUpdatedAt is not an ISO 8601 time.', {
      extensions: { code: 'BAD_USER_INPUT' },
    })
  }
  return time
}

/** `baseTimeOf` for a save that must name a row: `null` is refused too. */
export function requiredBaseTime(baseUpdatedAt: string | null | undefined): Date {
  const time = baseTimeOf(baseUpdatedAt)
  if (time === null) {
    throw new GraphQLError('baseUpdatedAt is required.', { extensions: { code: 'BAD_USER_INPUT' } })
  }
  return new Date(time)
}
