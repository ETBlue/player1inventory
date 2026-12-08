import { useApolloClient } from '@apollo/client/react'
import { useQuery } from '@tanstack/react-query'
import { db } from '@/db'
import {
  LocationNotesDocument,
  type LocationNotesQuery,
} from '@/generated/graphql'
import { type NoteTarget, noteTargetKey } from '@/types'
import { useDataMode } from './useDataMode'
import { useLocations } from './useLocations'

// Which notes a delete would take with it, for the delete confirms (notes
// design 10.6; plan task 7.4): a location with any note, and a vendor, shelf
// or recipe that a note at any location is about.
//
// | Mode | Read |
// |---|---|
// | local | every row of the `locationNotes` store (a household has few notes), read again when the page mounts |
// | cloud | the cached `LocationNotes` answer of each location the person can read, with NO request. A location whose notes this device has not read is not counted, so the confirm says "Its notes are deleted too." only when a note was FOUND (known gap G7) |

const WIRE_KIND = {
  LOCATION: 'location',
  VENDOR: 'vendor',
  SHELF: 'shelf',
  RECIPE: 'recipe',
} as const

type WireNote = LocationNotesQuery['locationNotes'][number]

function wireKey(note: WireNote): string {
  const kind = WIRE_KIND[note.kind]
  return kind === 'location'
    ? 'location'
    : noteTargetKey({ kind, id: note.targetId ?? null })
}

export interface NotesAbout {
  /** A note is about this vendor, shelf or recipe at some location. */
  aboutTarget: (target: NoteTarget) => boolean
  /** The location has at least one note. */
  atLocation: (locationId: string) => boolean
}

export function useNotesAbout(): NotesAbout {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const client = useApolloClient()
  const { data: locations = [] } = useLocations()

  const local = useQuery({
    queryKey: ['locationNotes', 'all'],
    queryFn: () => db.locationNotes.toArray(),
    enabled: !isCloud,
    staleTime: 0,
  })

  // [locationId, targetKey] of every note this device knows
  const rows: { locationId: string; targetKey: string }[] = isCloud
    ? locations.flatMap((location) => {
        // A cache read never sends a request. `?.`: the test setup's
        // stubbed client has no `readQuery`; a read of a broken cache entry
        // counts as "no note found" (G7)
        let cached: LocationNotesQuery | null | undefined
        try {
          cached = client.readQuery?.({
            query: LocationNotesDocument,
            variables: { locationId: location.id },
          })
        } catch {
          cached = null
        }
        return (cached?.locationNotes ?? []).map((n) => ({
          locationId: n.locationId,
          targetKey: wireKey(n),
        }))
      })
    : (local.data ?? [])

  return {
    aboutTarget: (target) => {
      const key = noteTargetKey(target)
      return rows.some((r) => r.targetKey === key)
    },
    atLocation: (locationId) => rows.some((r) => r.locationId === locationId),
  }
}
