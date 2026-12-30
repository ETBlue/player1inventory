import type { LocationWarningCounts } from '@p1i/types'
import { liveQuery } from 'dexie'
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import { getLocalLocationWarnings } from '@/db/operations'
import {
  useLocationViewPreferencesQuery,
  useLocationWarningsQuery,
} from '@/generated/graphql'
import {
  hasWarningSwitch,
  shownLocationWarnings,
  warningPlaceIds,
  warningTotal,
} from '@/lib/locationWarnings'
import {
  DEFAULT_SUB_LOCATION_VIEW,
  readSubLocationView,
  type SubLocationViewChoice,
} from '@/lib/subLocationView'
import { useDataMode } from './useDataMode'
import { useLocations } from './useLocations'
import {
  readLocalViewChoicesText,
  subscribeLocalViewChoices,
} from './useSubLocationView'

const EMPTY = new Map<string, LocationWarningCounts>()

/**
 * The counts of every location's warning mark (sub-locations plan PR W3,
 * task W3.4; design 4.7, N14). `countsOf(id)` is the counts to show, or
 * `undefined` when there is nothing to show (no switch on, nothing counted,
 * or a location the person has no role on).
 *
 * | Mode | Own counts | The person's view choice |
 * |---|---|---|
 * | cloud | `locationWarnings` (one request for every location) | `LocationViewPreferences` |
 * | local | a Dexie `liveQuery` of `getLocalLocationWarnings`, so every stock write shows at once | `localStorage` (`lib/subLocationView.ts`) |
 *
 * A location's sub-locations are added only with "Include sub-locations" AND
 * "Show warnings from sub-locations" (`shownLocationWarnings`). Both cloud
 * reads are skipped while no location has a switch on, and the choices are
 * read only when a location has a sub-location, so most households send no
 * extra request. `LocationWarnings` is in `QUERIES_BY_KIND` (STOCK, CATALOG),
 * so another tab's stock write updates the mark.
 */
export function useLocationWarnings(): {
  countsOf: (locationId: string) => LocationWarningCounts | undefined
  /** The locations whose warnings feed `locationId`'s mark, itself first
   * (`warningPlaceIds`): the warning panel lists their items. */
  placesOf: (locationId: string) => string[]
} {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { data: rows = [] } = useLocations()
  const anySwitch = rows.some(hasWarningSwitch)
  const anyTree = rows.some((row) => row.parentId)

  const cloud = useLocationWarningsQuery({
    skip: !isCloud || !anySwitch,
    fetchPolicy: 'cache-and-network',
  })
  const cloudChoices = useLocationViewPreferencesQuery({
    skip: !isCloud || !anySwitch || !anyTree,
    fetchPolicy: 'cache-and-network',
  })
  const local = useLocalWarnings(!isCloud && anySwitch)
  const localText = useSyncExternalStore(
    subscribeLocalViewChoices,
    readLocalViewChoicesText,
    () => '',
  )

  const own = useMemo(() => {
    if (!anySwitch) return EMPTY
    if (!isCloud) return local ?? EMPTY
    return new Map(
      (cloud.data?.locationWarnings ?? []).map((row) => [
        row.locationId,
        { expiring: row.expiring, notChecked: row.notChecked, low: row.low },
      ]),
    )
  }, [anySwitch, isCloud, local, cloud.data])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `localText` is the change signal for the stored local choices
  const choiceOf = useMemo(() => {
    if (!isCloud) {
      return (id: string): SubLocationViewChoice => readSubLocationView(id)
    }
    const byId = new Map(
      (cloudChoices.data?.locations ?? []).map((row) => [row.id, row]),
    )
    return (id: string): SubLocationViewChoice => {
      const row = byId.get(id)
      return row
        ? {
            includeSubLocations: row.includeSubLocations,
            includeSubLocationWarnings: row.includeSubLocationWarnings,
          }
        : DEFAULT_SUB_LOCATION_VIEW
    }
  }, [isCloud, cloudChoices.data, localText])

  const shown = useMemo(
    () => (own.size === 0 ? EMPTY : shownLocationWarnings(rows, own, choiceOf)),
    [rows, own, choiceOf],
  )

  const countsOf = useCallback(
    (locationId: string) => {
      const counts = shown.get(locationId)
      return counts && warningTotal(counts) > 0 ? counts : undefined
    },
    [shown],
  )
  const placesOf = useCallback(
    (locationId: string) => warningPlaceIds(rows, locationId, choiceOf),
    [rows, choiceOf],
  )
  return { countsOf, placesOf }
}

/** The local own counts, kept up to date by a Dexie `liveQuery`. */
function useLocalWarnings(
  enabled: boolean,
): Map<string, LocationWarningCounts> | undefined {
  const [data, setData] = useState<
    Map<string, LocationWarningCounts> | undefined
  >(undefined)
  useEffect(() => {
    if (!enabled) {
      setData(undefined)
      return
    }
    const subscription = liveQuery(() => getLocalLocationWarnings()).subscribe({
      next: setData,
      // A failed read shows no mark; the next write tries again
      error: () => setData(undefined),
    })
    return () => subscription.unsubscribe()
  }, [enabled])
  return data
}
