import { CombinedGraphQLErrors } from '@apollo/client/errors'

/**
 * The server's refusal of a location tree, or `null` for any other error:
 * a backup import (sub-locations design 5.2, owner answer N12), a move, a
 * new sub-location or the depth setting (design 2.3). Reads
 * `extensions.reason`, never the message text.
 *
 * `LOCATION_TREE_TOO_DEEP` from an import and from `setMaxLocationDepth`
 * carries the deep tree's top location and its levels in
 * `extensions.locationName` and `extensions.depth`; from a move or a create
 * it carries neither (`''` and `0` then).
 *
 * Sub-locations plan PR W1b: before it, a cloud import with a bad tree
 * showed the general import error.
 */
export function locationTreeRefusal(
  err: unknown,
):
  | { reason: 'LOCATION_CYCLE' }
  | { reason: 'LOCATION_TREE_TOO_DEEP'; locationName: string; depth: number }
  | null {
  if (!CombinedGraphQLErrors.is(err)) return null
  for (const e of err.errors) {
    const reason = e.extensions?.reason
    if (reason === 'LOCATION_CYCLE') return { reason }
    if (reason === 'LOCATION_TREE_TOO_DEEP') {
      const name = e.extensions?.locationName
      const depth = e.extensions?.depth
      return {
        reason,
        locationName: typeof name === 'string' ? name : '',
        depth: typeof depth === 'number' ? depth : 0,
      }
    }
  }
  return null
}
