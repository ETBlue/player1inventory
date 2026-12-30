import { LOCATION_PATH_SEPARATOR, type LocationTreeNode } from '@p1i/types'
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import {
  useLocationViewPreferencesQuery,
  useSetLocationViewPreferenceMutation,
} from '@/generated/graphql'
import {
  DEFAULT_SUB_LOCATION_VIEW,
  readSubLocationView,
  SUB_LOCATION_VIEW_EVENT,
  SUB_LOCATION_VIEW_KEY,
  type SubLocationViewChoice,
  writeSubLocationView,
} from '@/lib/subLocationView'
import type { Location } from '@/types'
import { useActiveLocation } from './useActiveLocation'
import { useDataMode } from './useDataMode'
import { useLocations } from './useLocations'

export interface SubLocationView extends SubLocationViewChoice {
  /** The active location has at least one sub-location: show the choice. */
  hasSubLocations: boolean
  /** `hasSubLocations` and "Include sub-locations": the total view is on. */
  totalView: boolean
  /** The active location first, then every place below it, in tree order.
   * Only the active location on the own view. */
  placeIds: string[]
  /** A place's label: its path below the active location ("Go bag › Power"),
   * or the active location's own name. */
  labelOf: (locationId: string) => string
  setChoice: (change: Partial<SubLocationViewChoice>) => Promise<void>
}

function findNode(
  nodes: readonly LocationTreeNode<Location>[],
  id: string,
): LocationTreeNode<Location> | undefined {
  for (const node of nodes) {
    if (node.row.id === id) return node
    const found = findNode(node.children, id)
    if (found) return found
  }
  return undefined
}

/** Every place of a node, the node first, then its children depth first. */
function placesOf(
  node: LocationTreeNode<Location>,
  prefix: string[],
  out: Array<{ id: string; path: string[] }>,
) {
  out.push({ id: node.row.id, path: prefix })
  for (const child of node.children) {
    placesOf(child, [...prefix, child.row.name], out)
  }
}

/** Calls `onChange` when the stored local choices change (this tab or another). */
export function subscribeLocalViewChoices(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === SUB_LOCATION_VIEW_KEY) onChange()
  }
  window.addEventListener(SUB_LOCATION_VIEW_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(SUB_LOCATION_VIEW_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** The stored local choices as text: the change signal for `useSyncExternalStore`. */
export function readLocalViewChoicesText(): string {
  try {
    return localStorage.getItem(SUB_LOCATION_VIEW_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * The person's view of the ACTIVE location (sub-locations design 4.3, plan
 * PR W2): "Include sub-locations" / "{name} only", and "Show warnings from
 * sub-locations". Default: both on (owner answer N5).
 *
 * | Mode | Where the choice is kept |
 * |---|---|
 * | cloud | the server, per person (`setLocationViewPreference`) |
 * | local | `localStorage`, per location, on this device (`lib/subLocationView.ts`) |
 *
 * The cloud read (`LocationViewPreferences`) runs only for a location with
 * sub-locations, so a household without any sends no extra request.
 */
export function useSubLocationView(): SubLocationView {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()
  const { tree } = useLocations()

  const places = useMemo(() => {
    // `?? []`: a test mock of `useLocations` may leave the tree out
    const node = findNode(tree ?? [], activeLocationId)
    const out: Array<{ id: string; path: string[] }> = []
    if (node) placesOf(node, [], out)
    return { out, name: node?.row.name ?? '' }
  }, [tree, activeLocationId])
  const hasSubLocations = places.out.length > 1

  // Local: re-read when the stored text changes (this tab or another one)
  const localText = useSyncExternalStore(
    subscribeLocalViewChoices,
    readLocalViewChoicesText,
    () => '',
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: `localText` is the change signal for the stored choice
  const localChoice = useMemo(
    () => readSubLocationView(activeLocationId),
    [activeLocationId, localText],
  )

  // The default choice while it loads: most people keep it, so the list
  // does not change when the answer comes
  const cloud = useLocationViewPreferencesQuery({
    skip: !isCloud || !hasSubLocations,
    fetchPolicy: 'cache-and-network',
  })
  const cloudRow = cloud.data?.locations.find(
    (row) => row.id === activeLocationId,
  )
  const choice: SubLocationViewChoice = isCloud
    ? cloudRow
      ? {
          includeSubLocations: cloudRow.includeSubLocations,
          includeSubLocationWarnings: cloudRow.includeSubLocationWarnings,
        }
      : DEFAULT_SUB_LOCATION_VIEW
    : localChoice

  const [saveCloud] = useSetLocationViewPreferenceMutation()
  const setChoice = useCallback(
    async (change: Partial<SubLocationViewChoice>) => {
      if (!isCloud) {
        writeSubLocationView(activeLocationId, change)
        return
      }
      await saveCloud({
        variables: { locationId: activeLocationId, ...change },
        optimisticResponse: {
          setLocationViewPreference: {
            __typename: 'Location',
            id: activeLocationId,
            ...choice,
            ...change,
          },
        },
      })
    },
    [isCloud, activeLocationId, saveCloud, choice],
  )

  const totalView = hasSubLocations && choice.includeSubLocations
  const placeIds = useMemo(
    () =>
      totalView ? places.out.map((place) => place.id) : [activeLocationId],
    [totalView, places, activeLocationId],
  )
  const labelOf = useCallback(
    (locationId: string) => {
      const place = places.out.find((p) => p.id === locationId)
      if (!place || place.path.length === 0) return places.name
      return place.path.join(LOCATION_PATH_SEPARATOR)
    },
    [places],
  )

  return {
    ...choice,
    hasSubLocations,
    totalView,
    placeIds,
    labelOf,
    setChoice,
  }
}
