import { NetworkStatus } from '@apollo/client'
import { useRef } from 'react'

/**
 * `true` once the SERVER has answered this query in this mount. Until then
 * `data` can be only the cache restored from IndexedDB, which can be old.
 * Used by `useLocations` (households H5c task H.7, decision T45) and
 * `useCartsOfVendor`. For a `cache-and-network` query.
 *
 * The rule: a `ready` status that comes right after `loading` or `refetch`
 * in this mount. That is the end of a network read of the query, and it
 * answered.
 *
 * `ready` alone is not enough (measured on Apollo 4.1.6, review of H.7):
 * - with `cache-and-network` the first status is `loading` over the
 *   restored cache, and a FAILED first leg (offline) gives `error` (1 → 8)
 *   with the cached rows still in `data`;
 * - after that `error`, a cache write by ANOTHER answer (for example
 *   `GetHouseholdLocations` writing `Location.myRole`) makes Apollo read
 *   the cache again (`reobserveCacheFirst`) and give `ready` (8 → 7) with
 *   the RESTORED rows. That write is server data for one entity's fields,
 *   not for this query's list.
 * So a `ready` that follows `error` (or follows `ready`) does not count.
 *
 * If React ever skipped the render with `refetch` and went straight from
 * `error` to `ready`, the read would not count. That is the safe side: the
 * rows count as old for longer. The flag never goes back to `false`: a later
 * failed refetch keeps an answer the server already sent.
 *
 * Refs written during render: `answeredRef` only goes from `false` to `true`,
 * and both refs record statuses Apollo really gave.
 */
export function useServerAnswered(
  query: { data?: unknown; networkStatus: NetworkStatus },
  /** Local mode passes `false`: the skipped query is not looked at. */
  enabled: boolean,
): boolean {
  const answeredRef = useRef(false)
  const lastStatusRef = useRef<NetworkStatus | undefined>(undefined)
  if (enabled) {
    const before = lastStatusRef.current
    if (
      !!query.data &&
      query.networkStatus === NetworkStatus.ready &&
      (before === NetworkStatus.loading || before === NetworkStatus.refetch)
    ) {
      answeredRef.current = true
    }
    lastStatusRef.current = query.networkStatus
  }
  return answeredRef.current
}
